-- Dinkle: scoring modes (Standard / Pro), scoring version 3. Run once in Supabase -> SQL Editor -> New query.
-- Run migrate-v2.sql first if you haven't.
-- 1. adds mode ('standard' or 'pro', default 'standard'); existing rows become 'standard'
-- 2. new rows default to scoring_version 3 (the page sends 3 explicitly)
-- 3. replaces puzzle_stats with puzzle_stats(p_no, p_mode, p_score, p_date): counts, average, histogram and
--    "you beat Y%" only against plays in the same mode and scoring version 3 (and, for a daily, the same date)
begin;

alter table public.plays add column if not exists mode text not null default 'standard';
alter table public.plays drop constraint if exists plays_mode_check;
alter table public.plays add constraint plays_mode_check check (mode in ('standard', 'pro'));
alter table public.plays alter column scoring_version set default 3;

create index if not exists plays_stats_idx on public.plays (puzzle_no, mode, scoring_version);

drop function if exists public.puzzle_stats(int, int);
drop function if exists public.puzzle_stats(int, text, int, date);
create function public.puzzle_stats(p_no int, p_mode text default 'standard', p_score int default null, p_date date default null)
returns table (plays int, avg_score numeric, histogram int[], beat_pct int)
language sql stable security definer set search_path = ''
as $$
  with s as (
    select score from public.plays
     where puzzle_no = p_no
       and mode = coalesce(p_mode, 'standard')
       and scoring_version = 3
       and (p_date is null or play_date = p_date)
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

revoke all on function public.puzzle_stats(int, text, int, date) from public;
grant execute on function public.puzzle_stats(int, text, int, date) to anon, authenticated;

commit;

-- Check:
--   select mode, scoring_version, count(*) from public.plays group by 1, 2 order by 1, 2;
--   select * from public.puzzle_stats(3, 'pro', 80, null);
