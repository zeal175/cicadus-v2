-- Paid / active subscription users (Dodo billing schema).
-- Adjust status list if you treat trialing/paused differently.

-- 1) Users with an active or trialing row in billing_subscriptions (source of truth from webhooks)
select
  u.id as app_user_id,
  u.auth_user_id,
  u.email,
  s.status,
  s.dodo_subscription_id,
  s.current_period_end
from public.app_users u
join public.billing_subscriptions s on s.user_id = u.id
where s.status in ('active', 'trialing')
order by s.updated_at desc nulls last;

-- 2) Users marked subscribed on app_users (may lag webhooks; useful for quick checks)
select
  id as app_user_id,
  auth_user_id,
  email,
  is_subscribed,
  subscription_tier,
  next_payment_at
from public.app_users
where is_subscribed = true
   or subscription_tier in ('solo', 'pro');

-- 3) Combined: “paid” if either an active subscription row exists OR app_users says subscribed
select distinct on (u.id)
  u.id as app_user_id,
  u.auth_user_id,
  u.email,
  u.is_subscribed,
  u.subscription_tier,
  s.status as subscription_status,
  s.current_period_end
from public.app_users u
left join public.billing_subscriptions s
  on s.user_id = u.id and s.status in ('active', 'trialing')
where s.id is not null
   or u.is_subscribed = true
   or u.subscription_tier in ('solo', 'pro')
order by u.id, s.current_period_end desc nulls last;
