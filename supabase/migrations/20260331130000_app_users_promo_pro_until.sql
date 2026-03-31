-- Product Hunt / launch promo: Pro-equivalent access until a fixed end time (set by app on redeem).

alter table public.app_users
  add column if not exists promo_pro_until timestamptz;

comment on column public.app_users.promo_pro_until is
  'When set and in the future, user is treated as Pro for entitlements (parallel to paid subscription).';
