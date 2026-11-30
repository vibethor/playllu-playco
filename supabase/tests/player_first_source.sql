-- =============================================================================
-- PLAYER FIRST SOURCE (tracking audit, 30 Nov 2026).
--
-- How a player first found us is written once, by the player's own session,
-- and never overwritten: the first touch is the one that counts.
--
-- Run:  node supabase/tests/run.mjs player_first_source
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

create function pg_temp.act_as(p_uid uuid)
returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;

create function pg_temp.act_as_anon()
returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
end $$;

create function pg_temp.probe(sql text)
returns text language plpgsql as $$
declare n integer;
begin
  -- `count(_p::text)`, never `count(*)`: see venue_map_url.sql.
  execute 'with _p as (' || sql || ') select count(_p::text) from _p' into n;
  return 'rows:' || n;
exception
  when insufficient_privilege then return 'denied';
  when others then
    if sqlstate = 'P0001' then return 'raise:' || sqlerrm; end if;
    return 'error:' || sqlstate;
end $$;

-- Reads a player past RLS, so an assertion sees what was stored and not what
-- the acting role may read.
create function pg_temp.player(p_id uuid)
returns public.players language sql security definer as $$
  select p.* from public.players p where p.id = p_id;
$$;

-- --- fixtures ----------------------------------------------------------------

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000f501', 'fs1@test.invalid'),
  ('a0000000-0000-0000-0000-00000000f502', 'fs2@test.invalid'),
  ('a0000000-0000-0000-0000-00000000f503', 'fs3@test.invalid');
insert into public.players (id, nickname, email, auth_user_id) values
  ('aaaa0000-0000-0000-0000-00000000f501', 'SourceFirst', 'fs1@test.invalid', 'a0000000-0000-0000-0000-00000000f501'),
  ('aaaa0000-0000-0000-0000-00000000f502', 'SourceMessy', 'fs2@test.invalid', 'a0000000-0000-0000-0000-00000000f502'),
  ('aaaa0000-0000-0000-0000-00000000f503', 'SourceEmpty', 'fs3@test.invalid', 'a0000000-0000-0000-0000-00000000f503');

-- =============================================================================
-- the columns
-- =============================================================================

select pg_temp.ok(
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'players'
      and column_name in ('first_source', 'first_medium', 'first_campaign', 'first_content',
                          'first_landing_path', 'first_referrer_host', 'first_source_at', 'heard_from')
      and is_nullable = 'YES') = 8,
  'players has the eight first-source columns, all nullable');

select pg_temp.ok(
  (pg_temp.player('aaaa0000-0000-0000-0000-00000000f501')).first_source_at is null,
  'a player starts with no first source');

-- =============================================================================
-- the first touch is recorded
-- =============================================================================

select pg_temp.act_as('a0000000-0000-0000-0000-00000000f501');
select pg_temp.ok(
  public.record_my_first_source('reclub', 'referral', 'city_sport_launch', 'listing', '/games', null),
  'a signed-in player records a first source');
reset role;

select pg_temp.ok(
  p.first_source = 'reclub' and p.first_medium = 'referral' and p.first_campaign = 'city_sport_launch'
    and p.first_content = 'listing' and p.first_landing_path = '/games'
    and p.first_referrer_host is null and p.first_source_at is not null,
  'the values are stored on the player''s own row',
  coalesce(p.first_source, '<null>'))
from pg_temp.player('aaaa0000-0000-0000-0000-00000000f501') p;

-- =============================================================================
-- and never overwritten
-- =============================================================================

select pg_temp.act_as('a0000000-0000-0000-0000-00000000f501');
select pg_temp.ok(
  not public.record_my_first_source('instagram', 'social', null, null, '/', null),
  'a second call reports that nothing was recorded');
reset role;

select pg_temp.ok(
  p.first_source = 'reclub' and p.first_landing_path = '/games',
  'the first touch is still the one stored',
  coalesce(p.first_source, '<null>'))
from pg_temp.player('aaaa0000-0000-0000-0000-00000000f501') p;

-- =============================================================================
-- what a browser sends is tidied before it is stored
-- =============================================================================

select pg_temp.act_as('a0000000-0000-0000-0000-00000000f502');
select pg_temp.ok(
  public.record_my_first_source('  WhatsApp ', ' Share', '', null,
    '/game/12?utm_source=whatsapp', 'L.Instagram.com '),
  'a messy first source is accepted');
reset role;

select pg_temp.ok(
  p.first_source = 'whatsapp' and p.first_medium = 'share' and p.first_campaign is null,
  'source and medium are trimmed and lower-cased; an empty value is stored as null',
  format('%s / %s / %s', p.first_source, p.first_medium, coalesce(p.first_campaign, '<null>')))
from pg_temp.player('aaaa0000-0000-0000-0000-00000000f502') p;

select pg_temp.ok(
  p.first_landing_path = '/game/12' and p.first_referrer_host = 'l.instagram.com',
  'the landing path loses its query string; the referrer host is lower-cased',
  format('%s / %s', p.first_landing_path, p.first_referrer_host))
from pg_temp.player('aaaa0000-0000-0000-0000-00000000f502') p;

-- =============================================================================
-- nothing to record, nothing recorded
-- =============================================================================

select pg_temp.act_as('a0000000-0000-0000-0000-00000000f503');
select pg_temp.ok(
  not public.record_my_first_source(null, '  ', null, null, null, ''),
  'a call with no value records nothing');
select pg_temp.ok(
  public.record_my_first_source(repeat('s', 500), null, null, null, '/' || repeat('p', 900), null),
  'an over-long value is accepted rather than refused');
reset role;

select pg_temp.ok(
  length(p.first_source) = 100 and length(p.first_landing_path) = 300,
  'over-long values are cut to the column limits',
  format('%s / %s', length(p.first_source), length(p.first_landing_path)))
from pg_temp.player('aaaa0000-0000-0000-0000-00000000f503') p;

-- =============================================================================
-- who may call it
-- =============================================================================

select pg_temp.act_as_anon();
select pg_temp.ok(
  pg_temp.probe($q$select public.record_my_first_source('x', null, null, null, null, null)$q$) = 'denied',
  'a signed-out visitor cannot call record_my_first_source');
reset role;

select pg_temp.ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
     from pg_proc p where p.proname = 'record_my_first_source'),
  'record_my_first_source is SECURITY DEFINER with an empty search_path');

select seq, label, case when passed then 'PASS' else 'FAIL' end as result, detail
from _results order by seq;

select count(*) as total,
       count(*) filter (where passed) as passed,
       count(*) filter (where not passed) as failed,
       case when count(*) filter (where not passed) = 0
            then 'ALL PASS' else 'HAS FAILURES' end as summary
from _results;

rollback;
