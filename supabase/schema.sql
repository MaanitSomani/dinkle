-- Dinkle: play tracking and optional accounts.
-- Paste this whole file into Supabase -> SQL Editor -> New query, then Run.
-- Safe to run again: it only creates what is missing and replaces the functions.

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------
create table if not exists public.plays (
  id          bigserial primary key,
  puzzle_no   int         not null check (puzzle_no > 0),
  play_date   date        not null,               -- the puzzle's date (the day it was the daily, or its release date for archive plays)
  daily       boolean     not null default false, -- true when played as that day's daily puzzle (drives streaks)
  anon_id     text        not null check (char_length(anon_id) between 8 and 64), -- random UUID kept in localStorage
  user_id     uuid        null references auth.users (id) on delete set null,
  score       int         not null check (score between 0 and 100),
  decisions   jsonb       null,                   -- the first-try recording, one object per decision: shot, aim, landing, scores, texts
  scoring_version int     not null default 4,     -- 4 = placement against the chosen shot (scoring.js); puzzle_stats only counts 4
  mode        text        not null default 'standard' check (mode in ('standard', 'pro')),  -- scoring mode the play was saved in
  created_at  timestamptz not null default now(),
  constraint plays_anon_date_key unique (anon_id, play_date)     -- one counted play per browser per date
);
-- Existing projects: run supabase/migrate-v2.sql, then migrate-v3.sql, then migrate-v4.sql, instead of re-running this file.

-- One counted play per account per date, even across devices.
-- Archive plays use the puzzle's release date; dailies use the day played, so recycled dailies get their own row.
create unique index if not exists plays_user_date_key on public.plays (user_id, play_date) where user_id is not null;
create index if not exists plays_puzzle_no_idx on public.plays (puzzle_no);
create index if not exists plays_puzzle_version_idx on public.plays (puzzle_no, scoring_version);
create index if not exists plays_stats_idx on public.plays (puzzle_no, mode, scoring_version);

-- created_at shown in US Central time (CST/CDT), filled in automatically.
alter table public.plays add column if not exists created_at_ct timestamp
  generated always as (created_at at time zone 'America/Chicago') stored;

-- Show every timestamptz (created_at included) in Central time in the SQL editor.
alter database postgres set timezone to 'America/Chicago';

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.plays enable row level security;

-- Nobody updates or deletes rows through the API. Claiming plays goes through claim_plays().
revoke update, delete, truncate on public.plays from anon, authenticated;

-- Table access for the website (newer Supabase projects don't grant this automatically).
-- RLS below still decides which rows each role can touch. anon gets no select at all.
revoke select on public.plays from anon;
grant insert on public.plays to anon, authenticated;
grant select on public.plays to authenticated;
grant usage, select on sequence public.plays_id_seq to anon, authenticated;

drop policy if exists "anyone can insert a play" on public.plays;
create policy "anyone can insert a play" on public.plays
  for insert to anon, authenticated
  with check (user_id is null or user_id = auth.uid());

drop policy if exists "users read their own plays" on public.plays;
create policy "users read their own plays" on public.plays
  for select to authenticated
  using (user_id = auth.uid());

-- No select policy for anon, so raw rows are never public.

-- ---------------------------------------------------------------------------
-- puzzle_stats(p_no, p_mode, p_score, p_date): count, average, 10-bucket histogram, and the share of other
-- players in the same mode who scored below p_score (null if p_score is null). Only scoring version 4.
-- p_date (optional) limits it to one day's plays, for the daily. Histogram buckets: 0-9, 10-19, ..., 90-100.
-- ---------------------------------------------------------------------------
drop function if exists public.puzzle_stats(int);
drop function if exists public.puzzle_stats(int, int);
create or replace function public.puzzle_stats(p_no int, p_mode text default 'standard', p_score int default null, p_date date default null)
returns table (plays int, avg_score numeric, histogram int[], beat_pct int)
language sql
stable
security definer
set search_path = ''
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

revoke all on function public.puzzle_stats(int, text, int, date) from public;
grant execute on function public.puzzle_stats(int, text, int, date) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- claim_plays(p_anon): attach this browser's anonymous plays to the signed-in
-- account. Skips dates the account already has a play for (the earlier one
-- stays counted). Returns how many rows were claimed.
-- ---------------------------------------------------------------------------
create or replace function public.claim_plays(p_anon text)
returns int
language plpgsql
volatile
security definer
set search_path = ''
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

revoke all on function public.claim_plays(text) from public, anon;
grant execute on function public.claim_plays(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Plays per day. Run this in the SQL editor (it is not exposed to the API):
--
--   select play_date,
--          count(*)                              as plays,
--          count(*) filter (where daily)         as daily_plays,
--          count(distinct anon_id)               as players,
--          count(*) filter (where user_id is not null) as signed_in_plays,
--          round(avg(score), 1)                  as avg_score
--     from public.plays
--    group by play_date
--    order by play_date desc;
--
-- By the day plays actually happened (Central time) instead of the puzzle's date:
--
--   select created_at_ct::date as day, count(*) as plays, count(distinct anon_id) as players
--     from public.plays group by 1 order by 1 desc;
-- ---------------------------------------------------------------------------
