-- 0040_pg_net_extensions_schema — advisor fix after 0039 (brief 56).
--
-- 0039's `create extension pg_net` landed in `public` (advisor 0014,
-- extension_in_public). pg_net can't SET SCHEMA, so re-create it in
-- `extensions`; its functions stay in schema `net`, so the cron job's
-- `net.http_post(...)` call (stored as text) is unchanged.
-- Applied 28 Nov 2026, right after 0039.

drop extension if exists pg_net;
create extension pg_net with schema extensions;
