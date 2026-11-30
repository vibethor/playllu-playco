-- =============================================================================
-- PLAYER FIRST SOURCE (tracking audit, 30 Nov 2026; approved by Jachym).
--
-- WHY. Sign-up stored the referral code and nothing else about how a player
-- found us. GA4 knows the source of a visit, but about a quarter of players
-- decline analytics cookies or block trackers, and GA4 cannot be joined to a
-- player row from the admin. So "where did this player come from" had no
-- answer anywhere.
--
-- WHAT. Eight nullable columns on `players` and one RPC the player's own
-- session calls once, after sign-up:
--
--   first_source / first_medium / first_campaign / first_content
--                         the utm_ tags of the first tagged visit
--   first_landing_path    the first page of that visit, without its query
--   first_referrer_host   the site that linked to us, when the browser said
--   first_source_at       when it was recorded; also the "already recorded" mark
--   heard_from            the player's own answer to "how did you hear about
--                         us?". No screen asks yet (CLAUDE.md §1.13: keep the
--                         column, hide the feature), so nothing writes it.
--
-- FIRST TOUCH WINS. `record_my_first_source` writes only while
-- `first_source_at` is null. A later visit from another channel never
-- replaces the first.
--
-- ADDITIVE ONLY: new nullable columns, new constraints that every existing row
-- satisfies (all values are null), one new function. Safe to run twice.
-- =============================================================================

alter table public.players add column if not exists first_source        text;
alter table public.players add column if not exists first_medium        text;
alter table public.players add column if not exists first_campaign      text;
alter table public.players add column if not exists first_content       text;
alter table public.players add column if not exists first_landing_path  text;
alter table public.players add column if not exists first_referrer_host text;
alter table public.players add column if not exists first_source_at     timestamptz;
alter table public.players add column if not exists heard_from          text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'players_first_source_lengths') then
    alter table public.players add constraint players_first_source_lengths check (
          char_length(coalesce(first_source, ''))        <= 100
      and char_length(coalesce(first_medium, ''))        <= 100
      and char_length(coalesce(first_campaign, ''))      <= 100
      and char_length(coalesce(first_content, ''))       <= 100
      and char_length(coalesce(first_landing_path, ''))  <= 300
      and char_length(coalesce(first_referrer_host, '')) <= 100
      and char_length(coalesce(heard_from, ''))          <= 50
    );
  end if;
end $$;

comment on column public.players.first_source is
  'utm_source of the player''s first tagged visit. Set once by record_my_first_source; never overwritten.';
comment on column public.players.first_landing_path is
  'First page of that visit, path only (no query string, so no tags or tokens are kept).';
comment on column public.players.first_source_at is
  'When the first source was recorded. Not null means record_my_first_source will not write again.';
comment on column public.players.heard_from is
  'The player''s own answer to "how did you hear about us?". Reserved: no screen writes it yet.';

-- -----------------------------------------------------------------------------
-- record_my_first_source — the signed-in player's own first touch, once.
--
-- Returns true when it wrote, false when there was nothing to write or a first
-- source is already on the row. Never raises for bad input: what a browser
-- sends is trimmed, lower-cased where case carries no meaning, and cut to the
-- column limits, because a sign-up must not fail over an analytics value.
-- -----------------------------------------------------------------------------
create or replace function public.record_my_first_source(
  p_source        text,
  p_medium        text,
  p_campaign      text,
  p_content       text,
  p_landing_path  text,
  p_referrer_host text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_tag_length  constant integer := 100;
  c_path_length constant integer := 300;
  v_me        public.players%rowtype;
  v_source    text := nullif(left(lower(btrim(coalesce(p_source, ''))), c_tag_length), '');
  v_medium    text := nullif(left(lower(btrim(coalesce(p_medium, ''))), c_tag_length), '');
  v_campaign  text := nullif(left(lower(btrim(coalesce(p_campaign, ''))), c_tag_length), '');
  v_content   text := nullif(left(lower(btrim(coalesce(p_content, ''))), c_tag_length), '');
  v_referrer  text := nullif(left(lower(btrim(coalesce(p_referrer_host, ''))), c_tag_length), '');
  -- Path only: everything from the first `?` or `#` is dropped, so no tag,
  -- token or flag from the address is ever stored.
  v_path      text := nullif(
    left(btrim(split_part(split_part(coalesce(p_landing_path, ''), '?', 1), '#', 1)), c_path_length), '');
begin
  -- Authorization: the caller's own row, found through their session.
  select * into v_me from public.players p where p.auth_user_id = auth.uid();
  if not found or v_me.first_source_at is not null then
    return false;
  end if;

  if v_path is not null and left(v_path, 1) <> '/' then
    v_path := null;
  end if;

  if coalesce(v_source, v_medium, v_campaign, v_content, v_referrer, v_path) is null then
    return false;
  end if;

  update public.players
     set first_source        = v_source,
         first_medium        = v_medium,
         first_campaign      = v_campaign,
         first_content       = v_content,
         first_landing_path  = v_path,
         first_referrer_host = v_referrer,
         first_source_at     = now()
   where id = v_me.id;

  return true;
end;
$$;

comment on function public.record_my_first_source(text, text, text, text, text, text) is
  'Writes the calling player''s first source once. False when already recorded or nothing to record.';

revoke all on function public.record_my_first_source(text, text, text, text, text, text) from public, anon;
grant execute on function public.record_my_first_source(text, text, text, text, text, text) to authenticated;
