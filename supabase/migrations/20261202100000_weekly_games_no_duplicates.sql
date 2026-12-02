-- =============================================================================
-- Weekly games: no duplicates (Jachym, 2 Dec 2026)
--
-- WHAT WENT WRONG. On 2 Dec the site showed two Friday 4 Dec games at Swish and two Tuesday 8 Dec games at Asoke.
-- Two holes in 20261118100000_playco_weekly_games.sql:
--
--   1. DELETING A WEEK BROUGHT IT BACK. A series is a chain of `repeats_from` links and the sweep copies the newest
--      game (the tip). Deleting the newest week made the week before it the tip again, so the next morning's sweep
--      made the deleted week a second time. Deleting a week in the middle was worse: `repeats_from` is ON DELETE SET
--      NULL, so the chain broke in two, the first half grew a new tip, and that week was made twice.
--   2. THE SWEEP NEVER LOOKED AT THE SLOT. A one-off game the admin made by hand at the series' venue and time got a
--      weekly twin beside it.
--
-- WHAT CHANGES (additive: two `create or replace`, no table touched).
--   * `extend_weekly_games` makes no game where a non-draft game already exists at the same venue and start time
--     (cancelled included: a cancelled week is still that week). The series waits; once that week has started, the
--     sweep carries on with the week after.
--   * `admin_delete_game`, for a game in a series:
--       - with a later week after it: the later week is re-linked to the week before, so the chain stays one piece
--         and the series keeps running;
--       - the newest week: the series is stopped (every earlier week unticked), so nothing comes back. Cancelling a
--         week still skips it without stopping the series.
-- =============================================================================

create or replace function public.extend_weekly_games(p_horizon_days integer default 8)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tip      public.games%rowtype;
  v_next     timestamptz;
  v_new_id   uuid;
  v_created  integer := 0;
  v_horizon  timestamptz := now() + make_interval(days => greatest(1, least(coalesce(p_horizon_days, 8), 28)));
  v_tz       text := public.app_timezone();
begin
  if not (public.is_admin_caller() or public.is_service_role()) then
    raise exception 'INSUFFICIENT_PERMISSION'
      using detail = 'extend_weekly_games requires an admin session or service role';
  end if;

  -- One sweep at a time; the partial unique index is the second line of defence.
  perform pg_advisory_xact_lock(hashtextextended('extend_weekly_games', 0));

  for v_tip in
    select g.*
      from public.games g
     where g.repeats_weekly
       and g.status <> 'draft'
       and not exists (select 1 from public.games n where n.repeats_from = g.id)
     order by g.starts_at
  loop
    loop
      -- A week later ON THE WALL CLOCK of the city, not 168 hours later.
      v_next := ((v_tip.starts_at at time zone v_tz) + interval '7 days') at time zone v_tz;

      -- A series switched back on after a gap does not back-fill past weeks.
      while v_next < now() loop
        v_next := ((v_next at time zone v_tz) + interval '7 days') at time zone v_tz;
      end loop;

      exit when v_next > v_horizon;

      -- An archived venue cannot take new games; the series simply stops growing.
      exit when v_tip.venue_id is null
        or exists (select 1 from public.venues v where v.id = v_tip.venue_id and v.archived_at is not null);

      -- 2 Dec 2026: the slot is already taken (a game made by hand, or a cancelled week). Never a second game there.
      exit when exists (
        select 1 from public.games o
         where o.venue_id = v_tip.venue_id
           and o.starts_at = v_next
           and o.status <> 'draft'
      );

      insert into public.games (
        venue, venue_id, starts_at, capacity, price_thb, status, city, brand,
        format, surface, notes, duration_minutes, allowed_skill_levels, subs_per_team,
        meeting_point, pitch_name, language, repeats_weekly, repeats_from
      )
      values (
        v_tip.venue, v_tip.venue_id, v_next, v_tip.capacity, v_tip.price_thb, 'published', v_tip.city, v_tip.brand,
        v_tip.format, v_tip.surface, v_tip.notes, v_tip.duration_minutes, v_tip.allowed_skill_levels,
        v_tip.subs_per_team, v_tip.meeting_point, v_tip.pitch_name, v_tip.language, true, v_tip.id
      )
      returning id into v_new_id;

      insert into public.game_organizer_contacts (
        game_id, organizer_name, organizer_phone, organizer_telegram, organizer_player_id
      )
      select v_new_id, c.organizer_name, c.organizer_phone, c.organizer_telegram, c.organizer_player_id
        from public.game_organizer_contacts c
       where c.game_id = v_tip.id;

      insert into public.events (event_type, game_id, metadata, city, brand)
      values ('game_published', v_new_id,
              jsonb_build_object('capacity', v_tip.capacity, 'price_thb', v_tip.price_thb,
                                 'repeats_from', v_tip.id),
              v_tip.city, v_tip.brand);

      v_created := v_created + 1;

      select * into v_tip from public.games g where g.id = v_new_id;
    end loop;
  end loop;

  return v_created;
end;
$$;

revoke execute on function public.extend_weekly_games(integer) from public;
grant execute on function public.extend_weekly_games(integer) to authenticated, service_role;

create or replace function public.admin_delete_game(p_game_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game     public.games%rowtype;
  v_bookings integer;
begin
  if not (public.is_admin_caller() or public.is_service_role()) then
    raise exception 'INSUFFICIENT_PERMISSION';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_game_id::text, 0));

  select * into v_game from public.games g where g.id = p_game_id;
  if not found then raise exception 'GAME_NOT_FOUND'; end if;

  -- ROUND 39: ONLY AN UPCOMING GAME WITH SOMEBODY STILL ON IT. A seat on a
  -- game that has kicked off — or been played, settled or cancelled — is
  -- history, and history goes with the game.
  if v_game.starts_at > now()
     and v_game.status not in ('played', 'settled', 'cancelled') then
    select count(*) into v_bookings
      from public.bookings b
     where b.game_id = p_game_id
       and b.status in ('reserved', 'confirmed');

    if v_bookings > 0 then
      raise exception 'GAME_HAS_BOOKINGS'
        using detail = v_bookings::text || ' live booking(s) — cancel the game first';
    end if;
  end if;

  /*
   * 2 Dec 2026 — A WEEK OF A SERIES. A later week is re-linked past the deleted one, so the chain stays whole. When
   * the deleted game is the newest week, the series is stopped from its first game on: otherwise the week before
   * becomes the newest again and the morning sweep re-creates the week just deleted.
   */
  if exists (select 1 from public.games n where n.repeats_from = p_game_id) then
    -- Unhook the deleted week first: one copy per game (`games_repeats_from_key`) would refuse two links to its parent.
    update public.games g set repeats_from = null where g.id = p_game_id;
    update public.games n
       set repeats_from = v_game.repeats_from
     where n.repeats_from = p_game_id;
  elsif v_game.repeats_from is not null or v_game.repeats_weekly then
    with recursive earlier(id, parent) as (
      select g.id, g.repeats_from from public.games g where g.id = v_game.repeats_from
      union all
      select g.id, g.repeats_from from public.games g join earlier e on g.id = e.parent
    )
    update public.games g
       set repeats_weekly = false
      from earlier
     where g.id = earlier.id;
  end if;

  delete from public.waitlist where game_id = p_game_id;

  /*
   * THE EVENT IS WRITTEN BEFORE THE DELETE, and its `game_id` is deliberately
   * NOT set: `events.game_id` references `games`, so a row pointing at a game
   * about to disappear would either block the delete or be cascaded away with
   * it — and the audit trail for a deletion is the one that must outlive the
   * thing deleted. The id goes in the metadata instead, where nothing
   * references it.
   */
  insert into public.events (event_type, metadata, city, brand)
  values ('game_deleted',
          jsonb_build_object('game_id', p_game_id, 'venue', v_game.venue,
                             'starts_at', v_game.starts_at, 'status', v_game.status),
          v_game.city, v_game.brand);

  delete from public.events where game_id = p_game_id;
  delete from public.games where id = p_game_id;
end
$$;

revoke execute on function public.admin_delete_game(uuid) from public;
grant execute on function public.admin_delete_game(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- VERIFICATION — shape only. No game is created or deleted.
-- -----------------------------------------------------------------------------
do $$
begin
  if position('o.starts_at = v_next' in pg_get_functiondef('public.extend_weekly_games(integer)'::regprocedure)) = 0 then
    raise exception 'weekly games no duplicates: the sweep does not check the slot';
  end if;
  if position('set repeats_from = v_game.repeats_from' in pg_get_functiondef('public.admin_delete_game(uuid)'::regprocedure)) = 0 then
    raise exception 'weekly games no duplicates: delete does not keep the series joined';
  end if;
end;
$$;
