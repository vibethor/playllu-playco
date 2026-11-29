-- =============================================================================
-- games_played_one_rule — every screen counts the same games (the owner, 29 Nov 2026)
--
-- Run:  node supabase/tests/run.mjs games_played_one_rule
--
-- A game that finished last night but has not been swept to `played` yet must count on the lineup, the public
-- profile and players met, exactly as on the player's own page. A game we cancelled, and a game the player cancelled
-- out of, never count.
-- =============================================================================

begin;

create temp table _results (
  seq serial primary key, label text, passed boolean, detail text
) on commit drop;

create function pg_temp.ok(cond boolean, label text, detail text default '')
returns void language plpgsql security definer as $$
begin
  insert into _results (label, passed, detail) values (label, cond, detail);
end $$;

-- --- fixtures ----------------------------------------------------------------

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-0000000c0601', 'count-me@test.invalid'),
  ('a0000000-0000-0000-0000-0000000c0602', 'count-mate@test.invalid');

insert into public.players (id, nickname, email, auth_user_id) values
  ('c0600000-0000-0000-0000-0000000c0601', 'CountMe', 'count-me@test.invalid', 'a0000000-0000-0000-0000-0000000c0601'),
  ('c0600000-0000-0000-0000-0000000c0602', 'CountMate', 'count-mate@test.invalid', 'a0000000-0000-0000-0000-0000000c0602');

insert into public.games (id, venue, starts_at, capacity, price_thb, status, duration_minutes, game_number) values
  -- Settled a week ago.
  ('c0600000-0000-0000-0000-00000000ea01', 'Count Hall', now() - interval '7 days', 18, 300, 'settled', 120, 960001),
  -- Finished three hours ago; the sweep has not run yet, so it is still 'full'.
  ('c0600000-0000-0000-0000-00000000ea02', 'Count Hall', now() - interval '5 hours', 18, 300, 'full', 120, 960002),
  -- Settled, but CountMe cancelled out of it.
  ('c0600000-0000-0000-0000-00000000ea03', 'Count Hall', now() - interval '3 days', 18, 300, 'settled', 120, 960003),
  -- Kicked off an hour ago and still running.
  ('c0600000-0000-0000-0000-00000000ea04', 'Count Hall', now() - interval '1 hour', 18, 300, 'published', 120, 960004),
  -- Tonight, still to come: the lineup this test reads.
  ('c0600000-0000-0000-0000-00000000ea05', 'Count Hall', now() + interval '6 hours', 18, 300, 'published', 120, 960005);

insert into public.bookings (game_id, player_id, status, payment_method, price_thb, credit_applied_thb, guest_count)
values
  ('c0600000-0000-0000-0000-00000000ea01', 'c0600000-0000-0000-0000-0000000c0601', 'confirmed', 'qr', 300, 0, 0),
  ('c0600000-0000-0000-0000-00000000ea02', 'c0600000-0000-0000-0000-0000000c0601', 'confirmed', 'qr', 300, 0, 0),
  ('c0600000-0000-0000-0000-00000000ea02', 'c0600000-0000-0000-0000-0000000c0602', 'confirmed', 'qr', 300, 0, 0),
  ('c0600000-0000-0000-0000-00000000ea03', 'c0600000-0000-0000-0000-0000000c0601', 'cancelled', 'qr', 300, 0, 0),
  ('c0600000-0000-0000-0000-00000000ea04', 'c0600000-0000-0000-0000-0000000c0601', 'confirmed', 'qr', 300, 0, 0),
  ('c0600000-0000-0000-0000-00000000ea05', 'c0600000-0000-0000-0000-0000000c0601', 'confirmed', 'qr', 300, 0, 0);

-- =============================================================================
-- THE RULE
-- =============================================================================

select pg_temp.ok(
  public.game_has_been_played('full', now() - interval '5 hours', 120),
  'a full game past its final whistle has been played');

select pg_temp.ok(
  not public.game_has_been_played('published', now() - interval '1 hour', 120),
  'a game still running has not');

select pg_temp.ok(
  not public.game_has_been_played('cancelled', now() - interval '5 days', 120),
  'a cancelled game never has');

-- =============================================================================
-- EVERY SCREEN AGREES: settled + finished-unswept = 2; the cancelled booking and the running game do not count
-- =============================================================================

select pg_temp.ok(
  (select games_played from public.game_roster_public
    where game_id = 'c0600000-0000-0000-0000-00000000ea05' and nickname = 'CountMe') = 2,
  'the lineup counts 2',
  'got ' || coalesce((select games_played::text from public.game_roster_public
    where game_id = 'c0600000-0000-0000-0000-00000000ea05' and nickname = 'CountMe'), 'null'));

select pg_temp.ok(
  (public.public_player_profile('CountMe')).games_played = 2,
  'the public profile counts 2',
  'got ' || coalesce((public.public_player_profile('CountMe')).games_played::text, 'null'));

select pg_temp.ok(
  (public.public_player_profile('CountMe')).hours = 4,
  'and 4 hours on court',
  'got ' || coalesce((public.public_player_profile('CountMe')).hours::text, 'null'));

select pg_temp.ok(
  public.players_met('c0600000-0000-0000-0000-0000000c0601') = 1,
  'players met includes last night''s game',
  'got ' || public.players_met('c0600000-0000-0000-0000-0000000c0601')::text);

select pg_temp.ok(
  has_table_privilege('anon', 'public.game_roster_public', 'select'),
  'the lineup is still readable by anyone');

select seq, label, case when passed then 'PASS' else 'FAIL' end as result, detail
from _results order by seq;

select count(*) as total,
       count(*) filter (where passed) as passed,
       count(*) filter (where not passed) as failed,
       case when count(*) filter (where not passed) = 0
            then 'ALL PASS' else 'HAS FAILURES' end as summary
from _results;

rollback;
