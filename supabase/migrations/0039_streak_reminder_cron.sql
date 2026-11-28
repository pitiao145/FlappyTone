-- 0039_streak_reminder_cron — hourly trigger for the streak email (brief 56).
--
-- pg_cron calls api/remind.ts every hour at :05 (pg_net POST). The function
-- itself decides who is due (19:00 local, streak at risk, max 1 a day).
-- Vercel Hobby cron runs once a day only, so it can't hit each player's
-- evening; this is why the trigger lives in Supabase.
--
-- Before applying, the Vault must hold the shared secret (same value as the
-- Vercel env var REMIND_CRON_SECRET), created by hand, never in a migration:
--   select vault.create_secret('<secret>', 'remind_cron_secret');
--
-- Rollback:
--   select cron.unschedule('streak-reminders');

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'streak-reminders',
  '5 * * * *',
  $job$
  select net.http_post(
    url     := 'https://flappytone.com/api/remind?action=send',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-remind-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'remind_cron_secret')
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $job$
);
