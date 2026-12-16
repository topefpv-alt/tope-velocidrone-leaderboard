-- Failsafe Racing League: a dependable 10-minute timer for the leaderboard update.
-- GitHub's own schedule skips most runs, so Supabase asks GitHub to run
-- "Update leaderboards" every 10 minutes instead. Safe to run again.
--
-- Before running this, put a GitHub token in Supabase's Vault under the name
-- github_dispatch_token (see README, "Dependable updates"). The token never goes in this file.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Replace the job if it already exists.
select cron.unschedule(jobid) from cron.job where jobname = 'frl-update-leaderboards';

select cron.schedule(
  'frl-update-leaderboards',
  '*/10 * * * *',
  $job$
  select net.http_post(
    url := 'https://api.github.com/repos/topefpv-alt/tope-velocidrone-leaderboard/actions/workflows/update.yml/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'github_dispatch_token' limit 1),
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'frl-leaderboard-timer',
      'Content-Type', 'application/json'
    ),
    body := '{"ref":"main"}'::jsonb
  );
  $job$
);

-- Every minute while a qualifying or time trial window is open (and until its final read):
-- a fast sync of just those race tracks. Nothing runs when no window is open.
select cron.unschedule(jobid) from cron.job where jobname = 'frl-qualifying-sync';

select cron.schedule(
  'frl-qualifying-sync',
  '* * * * *',
  $job$
  select net.http_post(
    url := 'https://api.github.com/repos/topefpv-alt/tope-velocidrone-leaderboard/actions/workflows/update.yml/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'github_dispatch_token' limit 1),
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'frl-leaderboard-timer',
      'Content-Type', 'application/json'
    ),
    body := '{"ref":"main","inputs":{"mode":"qualifying"}}'::jsonb
  )
  where exists (
    select 1 from public.events e
    where e.status <> 'finished'
      and e.settings -> 'qualifying' ->> 'sync' = 'true'
      and coalesce(e.qualifying_status ->> 'done', 'false') <> 'true'
      and now() >= (e.settings -> 'qualifying' ->> 'opensAt')::timestamptz
      and now() <= (e.settings -> 'qualifying' ->> 'closesAt')::timestamptz + interval '30 minutes'
  );
  $job$
);

-- Check it (a minute or two after a 10-minute mark):
--   select status, start_time from cron.job_run_details order by start_time desc limit 5;
--   select status_code, content, created from net._http_response order by created desc limit 5;
-- status_code 204 = GitHub started the update. 401 = the token is wrong or expired.
-- To stop the timers: select cron.unschedule('frl-update-leaderboards'); select cron.unschedule('frl-qualifying-sync');
