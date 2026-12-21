-- Dinkle: scoring v2 migration. Run once in Supabase -> SQL Editor -> New query.
-- 1. deletes plays created before today (US Central), which used the old scoring
-- 2. adds scoring_version (existing rows from today get 2)
-- 3. changes the unique key from (anon_id, puzzle_no) to (anon_id, play_date), and the same for accounts
-- 4. replaces puzzle_stats (version 2 only) and claim_plays (by play_date)
begin;

delete from public.plays
 where created_at < (date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago');

alter table public.plays add column if not exists scoring_version int not null default 2;

-- Keep only the earliest row per browser per date (and per account per date) so the new keys can be added.
delete from public.plays p using public.plays q
 where p.anon_id = q.anon_id and p.play_date = q.play_date and p.id > q.id;
delete from public.plays p using public.plays q
 where p.user_id is not null and p.user_id = q.user_id and p.play_date = q.play_date and p.id > q.id;

alter table public.plays drop constraint if exists plays_anon_puzzle_key;
alter table public.plays drop constraint if exists plays_anon_date_key;
alter table public.plays add constraint plays_anon_date_key unique (anon_id, play_date);

drop index if exists public.plays_user_puzzle_key;
create unique index if not exists plays_user_date_key on public.plays (user_id, play_date) where user_id is not null;
create index if not exists plays_puzzle_version_idx on public.plays (puzzle_no, scoring_version);

create or replace function public.puzzle_stats(p_no int, p_score int default null)
returns table (plays int, avg_score numeric, histogram int[], beat_pct int)
language sql stable security definer set search_path = ''
as $$
  with s as (
    select score from public.plays where puzzle_no = p_no and scoring_version = 2
  ),
  b as (
    select least(score / 10, 9) as bucket, count(*)::int as n from s group by 1
  )
  select
    (select count(*)::int from s),
    (select round(avg(score), 1) from s),
    (select array_agg(coalesce(b.n, 0) order by g.i)
       from generate_series(0, 9) as g(i) left join b on b.bucket = g.i),
    case
      when p_score is null then null
      when (select count(*) from s) <= 1 then null
      else round(100.0 * (select count(*) from s where score < p_score)
                 / ((select count(*) from s) - 1))::int
    end;
$$;

create or replace function public.claim_plays(p_anon text)
returns int
language plpgsql volatile security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  n int;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  update public.plays p
     set user_id = uid
   where p.anon_id = p_anon
     and p.user_id is null
     and not exists (
       select 1 from public.plays q where q.user_id = uid and q.play_date = p.play_date
     );
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.puzzle_stats(int, int) from public;
grant execute on function public.puzzle_stats(int, int) to anon, authenticated;
revoke all on function public.claim_plays(text) from public, anon;
grant execute on function public.claim_plays(text) to authenticated;

commit;

-- Check:
--   select conname from pg_constraint where conrelid = 'public.plays'::regclass;   -- plays_anon_date_key, no plays_anon_puzzle_key
--   select scoring_version, count(*), min(created_at_ct) from public.plays group by 1;
--   select * from public.puzzle_stats(1, 80);
