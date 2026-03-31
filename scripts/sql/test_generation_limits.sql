-- Testing generation limits for /api/citation-jobs (research, citation_tree, pdfUpload).
-- Logic: lib/billing/billingCore.js → consumeGenerationCredit(req, res, docs, usageKind)
--   • Signed-in free tier (usage_kind on generation_usage_events):
--       research: 3 / UTC day, citation_tree (+ pdfUpload): 4 / UTC day
--   • Legacy path (no usage_kind): combined cap 4 / UTC day + anonymous cookie window (see billingCore).
--   • Empty billing_subscriptions is fine; app_users row is created on first billing call.

-- 1) Ensure your user exists in app_users (normally created when you GET /api/billing/entitlement while logged in).
--    Find auth user id in Supabase Dashboard → Authentication → Users, then:

-- insert into public.app_users (auth_user_id, email)
-- values ('YOUR_AUTH_USER_UUID'::uuid, 'you@example.com')
-- on conflict (auth_user_id) do update set email = excluded.email;

-- 2) Optional: entitlement row (used by getEntitlementSummary; not required for the 4/day free cap in consumeGenerationCredit).
-- insert into public.user_entitlements (user_id)
-- select id from public.app_users where auth_user_id = 'YOUR_AUTH_USER_UUID'::uuid
-- on conflict (user_id) do nothing;

-- 3) Simulate "quota exhausted" for today (after migration adds usage_kind):
--    Research: insert 3 docs with usage_kind = 'research'
--    Citation tree: insert 4 docs with usage_kind = 'citation_tree'

/*
insert into public.generation_usage_events (user_id, docs_requested, access_mode, allowed, reason, usage_kind)
select 'APP_USER_ID'::uuid, 1, 'freemium', true, 'load_test', 'research'
from generate_series(1, 3);

insert into public.generation_usage_events (user_id, docs_requested, access_mode, allowed, reason, usage_kind)
select 'APP_USER_ID'::uuid, 1, 'freemium', true, 'load_test', 'citation_tree'
from generate_series(1, 4);
*/

-- 4) Reset today's test usage (delete rows you inserted for testing):
-- delete from public.generation_usage_events
-- where user_id = 'APP_USER_ID'::uuid and reason = 'load_test_exhaust';

-- 5) Verify counts for today (UTC midnight boundary matches billingCore.getCurrentDailyWindow):
-- select coalesce(sum(docs_requested), 0) as freemium_docs_today
-- from public.generation_usage_events
-- where user_id = 'APP_USER_ID'::uuid
--   and access_mode = 'freemium'
--   and allowed = true
--   and created_at >= (date_trunc('day', now() at time zone 'utc') at time zone 'utc');
