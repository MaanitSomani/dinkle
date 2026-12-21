-- Dinkle: scoring version 4 (placement against the chosen shot's own ideal). Run once in Supabase -> SQL Editor.
-- No table changes: first-try recordings go in the existing plays.decisions column. Nothing is deleted.
begin;

alter table public.plays alter column scoring_version set default 4;

create or replace function public.puzzle_stats(p_no int, p_mode text default 'standard', p_score int default null, p_date date default null)
returns table (plays int, avg_score numeric, histogram int[], beat_pct int)
language sql stable security definer set search_path = ''
as $$
  with s as (
    select score from public.plays
     where puzzle_no = p_no
       and mode = coalesce(p_mode, 'standard')
       and scoring_version = 4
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

commit;
