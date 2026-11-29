-- =============================================================================
-- GAMES PLAYED: ONE RULE ACROSS THE PLATFORM (the owner, 29 Nov 2026)
-- =============================================================================
--
-- "The game list, the amount of the games on your profile, the already played
-- games don't match ... we need to accurately track this across all the
-- platform."
--
-- The lineup count (`game_roster_public.games_played`), the public profile
-- (`public_player_profile`) and players met (`players_met`) counted a game only
-- once the nightly sweep had marked it `played`/`settled`. The player's own
-- profile counted it at the final whistle. A game that ended last night was
-- therefore on one screen and missing from the next until the sweep ran.
--
-- THE RULE, stated once here and once in `lib/games/played.ts`: a booking
-- counts when the spot was held (`reserved`/`confirmed`) and the game happened
-- (`played`/`settled`, or `published`/`full` and past kick-off + duration).
-- A cancelled game never counts.
--
-- ADDITIVE: one new function; the view and two functions are replaced with the
-- same signatures, columns and grants. No data changes.
-- =============================================================================

create or replace function public.game_has_been_played(
  p_status     public.game_status,
  p_starts_at  timestamptz,
  p_duration   integer)
returns boolean
language sql
stable
set search_path = ''
as $$
  -- 60 = `policy.game.durationMinutes`, restated: SQL cannot read TypeScript.
  select p_status in ('played', 'settled')
      or (p_status in ('published', 'full')
          and p_starts_at + make_interval(mins => coalesce(p_duration, 60)) <= now());
$$;

revoke execute on function public.game_has_been_played(public.game_status, timestamptz, integer) from public;
grant execute on function public.game_has_been_played(public.game_status, timestamptz, integer)
  to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- The lineup. Same columns, same order, same filters; only `games_played`
-- changes. `security_invoker = false` and the grants carry over with
-- `create or replace`.
-- -----------------------------------------------------------------------------
create or replace view public.game_roster_public
with (security_invoker = false)
as
select b.game_id,
       p.nickname,
       p.photo_path,
       (select count(*)
          from public.bookings b2
          join public.games g2 on g2.id = b2.game_id
         where b2.player_id = p.id
           and b2.status in ('reserved', 'confirmed')
           and public.game_has_been_played(g2.status, g2.starts_at, g2.duration_minutes))::integer
         as games_played,
       (p.auth_user_id is null) as is_guest,
       null::text as guest_of,
       null::integer as guest_index
  from public.bookings b
  join public.players p on p.id = b.player_id
  join public.games g on g.id = b.game_id
 where g.status in ('published', 'full', 'played', 'settled')
   and public.booking_holds_seat(b.status, b.payment_pending_at)
union all
select b.game_id,
       null::text as nickname,
       null::text as photo_path,
       0 as games_played,
       true as is_guest,
       p.nickname as guest_of,
       seat.seat as guest_index
  from public.bookings b
  join public.players p on p.id = b.player_id
  join public.games g on g.id = b.game_id
 cross join lateral generate_series(1, b.guest_count) as seat(seat)
 where g.status in ('published', 'full', 'played', 'settled')
   and public.booking_holds_seat(b.status, b.payment_pending_at)
   and b.guest_count > 0
union all
select g.id as game_id,
       null::text as nickname,
       null::text as photo_path,
       0 as games_played,
       true as is_guest,
       null::text as guest_of,
       seat.seat as guest_index
  from public.games g
 cross join lateral generate_series(1, g.guest_count) as seat(seat)
 where g.status in ('published', 'full', 'played', 'settled')
   and g.guest_count > 0;

grant select on public.game_roster_public to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Players met: the same games.
-- -----------------------------------------------------------------------------
create or replace function public.players_met(p_player_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct other.player_id)::integer
    from public.bookings mine
    join public.games g
      on g.id = mine.game_id
     and public.game_has_been_played(g.status, g.starts_at, g.duration_minutes)
    join public.bookings other
      on other.game_id = mine.game_id
     and other.player_id <> mine.player_id
     and other.status in ('reserved', 'confirmed')
     and other.attendance is distinct from 'no_show'
    join public.players op
      on op.id = other.player_id
     and op.auth_user_id is not null
   where mine.player_id = p_player_id
     and mine.status in ('reserved', 'confirmed')
     and mine.attendance is distinct from 'no_show';
$$;

-- -----------------------------------------------------------------------------
-- The public profile: games, hours and pitches over the same games.
-- -----------------------------------------------------------------------------
create or replace function public.public_player_profile(p_nickname text)
returns public.public_profile
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_default_minutes constant integer := 60;
  v_player public.players%rowtype;
  v_out    public.public_profile;
begin
  if p_nickname is null or btrim(p_nickname) = '' then
    return null;
  end if;

  select * into v_player
    from public.players p
   where lower(p.nickname) = lower(btrim(p_nickname))
     and p.auth_user_id is not null;

  if not found then
    return null;
  end if;

  v_out.nickname    := v_player.nickname;
  v_out.photo_path  := v_player.photo_path;
  v_out.cover_path  := v_player.cover_path;
  v_out.country     := v_player.country;
  v_out.skill_level := v_player.skill_level::text;
  v_out.positions   := coalesce(v_player.positions, '{}');

  select
      count(*)::integer,
      coalesce(sum(coalesce(g.duration_minutes, v_default_minutes)), 0)::numeric / 60,
      count(distinct coalesce(g.venue_id::text, g.venue))::integer
    into v_out.games_played, v_out.hours, v_out.venues
    from public.bookings b
    join public.games g on g.id = b.game_id
   where b.player_id = v_player.id
     and b.status in ('reserved', 'confirmed')
     and public.game_has_been_played(g.status, g.starts_at, g.duration_minutes);

  v_out.players_met := public.players_met(v_player.id);

  return v_out;
end;
$$;
