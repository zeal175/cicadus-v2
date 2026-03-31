-- Supabase schema for Dodo Payments integration
-- Safe to add alongside current app flow (no breaking API/data-flow changes).

create extension if not exists pgcrypto;

-- Keep updated_at columns in sync.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Optional app-side user profile table. Links cleanly with Supabase Auth users.
create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete cascade,
  email text unique,
  full_name text,
  is_subscribed boolean not null default false,
  subscription_tier text not null default '' check (subscription_tier in ('', 'solo', 'pro')),
  next_payment_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.app_users
  add column if not exists is_subscribed boolean not null default false;
alter table public.app_users
  add column if not exists subscription_tier text not null default '';
alter table public.app_users
  add column if not exists next_payment_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'app_users_subscription_tier_check'
  ) then
    alter table public.app_users
      add constraint app_users_subscription_tier_check
      check (subscription_tier in ('', 'solo', 'pro'));
  end if;
end $$;

drop trigger if exists trg_app_users_updated_at on public.app_users;
create trigger trg_app_users_updated_at
before update on public.app_users
for each row execute procedure public.set_updated_at();

-- Dodo customer mapping per signed-in user.
create table if not exists public.billing_customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  dodo_customer_id text not null unique,
  email text,
  name text,
  phone text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id)
);

drop trigger if exists trg_billing_customers_updated_at on public.billing_customers;
create trigger trg_billing_customers_updated_at
before update on public.billing_customers
for each row execute procedure public.set_updated_at();

-- Product catalog mirror from Dodo.
create table if not exists public.billing_products (
  dodo_product_id text primary key,
  name text not null,
  description text,
  active boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_billing_products_updated_at on public.billing_products;
create trigger trg_billing_products_updated_at
before update on public.billing_products
for each row execute procedure public.set_updated_at();

-- Price mirror from Dodo.
create table if not exists public.billing_prices (
  dodo_price_id text primary key,
  dodo_product_id text not null references public.billing_products(dodo_product_id) on delete cascade,
  currency text not null,
  unit_amount bigint not null check (unit_amount >= 0),
  recurring_interval text check (recurring_interval in ('day', 'week', 'month', 'year')),
  recurring_interval_count int check (recurring_interval_count is null or recurring_interval_count > 0),
  active boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_billing_prices_updated_at on public.billing_prices;
create trigger trg_billing_prices_updated_at
before update on public.billing_prices
for each row execute procedure public.set_updated_at();

-- Subscriptions synced from Dodo webhook + checkout callbacks.
create table if not exists public.billing_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  dodo_subscription_id text not null unique,
  dodo_customer_id text not null references public.billing_customers(dodo_customer_id) on delete cascade,
  dodo_product_id text references public.billing_products(dodo_product_id) on delete set null,
  dodo_price_id text references public.billing_prices(dodo_price_id) on delete set null,
  status text not null check (
    status in (
      'trialing',
      'active',
      'past_due',
      'paused',
      'canceled',
      'unpaid',
      'incomplete',
      'incomplete_expired'
    )
  ),
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  canceled_at timestamptz,
  trial_end timestamptz,
  raw_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.billing_subscriptions
  add column if not exists dodo_product_id text references public.billing_products(dodo_product_id) on delete set null;

drop trigger if exists trg_billing_subscriptions_updated_at on public.billing_subscriptions;
create trigger trg_billing_subscriptions_updated_at
before update on public.billing_subscriptions
for each row execute procedure public.set_updated_at();

-- Payment records synced from Dodo charge/payment events.
create table if not exists public.billing_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  dodo_payment_id text not null unique,
  dodo_customer_id text references public.billing_customers(dodo_customer_id) on delete set null,
  dodo_subscription_id text references public.billing_subscriptions(dodo_subscription_id) on delete set null,
  amount bigint not null check (amount >= 0),
  currency text not null,
  status text not null check (
    status in ('requires_payment_method', 'processing', 'succeeded', 'failed', 'refunded', 'canceled')
  ),
  paid_at timestamptz,
  failed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  raw_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_billing_payments_updated_at on public.billing_payments;
create trigger trg_billing_payments_updated_at
before update on public.billing_payments
for each row execute procedure public.set_updated_at();

-- Webhook log + idempotency guard.
create table if not exists public.billing_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'dodo',
  event_id text not null,
  event_type text not null,
  livemode boolean,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  processing_error text,
  unique (provider, event_id)
);

create index if not exists idx_billing_subscriptions_user on public.billing_subscriptions(user_id);
create index if not exists idx_billing_subscriptions_status on public.billing_subscriptions(status);
create index if not exists idx_billing_payments_user on public.billing_payments(user_id);
create index if not exists idx_billing_payments_subscription on public.billing_payments(dodo_subscription_id);
create index if not exists idx_billing_webhook_events_unprocessed on public.billing_webhook_events(processed_at) where processed_at is null;

-- --------------------
-- Row Level Security
-- --------------------
alter table public.app_users enable row level security;
alter table public.billing_customers enable row level security;
alter table public.billing_subscriptions enable row level security;
alter table public.billing_payments enable row level security;

-- app_users: user can read/update own profile row
drop policy if exists "app_users_select_own" on public.app_users;
create policy "app_users_select_own"
on public.app_users for select
using (auth.uid() = auth_user_id);

drop policy if exists "app_users_update_own" on public.app_users;
create policy "app_users_update_own"
on public.app_users for update
using (auth.uid() = auth_user_id)
with check (auth.uid() = auth_user_id);

-- billing tables: user can access only own rows.
drop policy if exists "billing_customers_select_own" on public.billing_customers;
create policy "billing_customers_select_own"
on public.billing_customers for select
using (
  exists (
    select 1
    from public.app_users u
    where u.id = billing_customers.user_id
      and u.auth_user_id = auth.uid()
  )
);

drop policy if exists "billing_subscriptions_select_own" on public.billing_subscriptions;
create policy "billing_subscriptions_select_own"
on public.billing_subscriptions for select
using (
  exists (
    select 1
    from public.app_users u
    where u.id = billing_subscriptions.user_id
      and u.auth_user_id = auth.uid()
  )
);

drop policy if exists "billing_payments_select_own" on public.billing_payments;
create policy "billing_payments_select_own"
on public.billing_payments for select
using (
  exists (
    select 1
    from public.app_users u
    where u.id = billing_payments.user_id
      and u.auth_user_id = auth.uid()
  )
);

-- Service-role writes (webhooks/backend) bypass RLS automatically.

-- =====================================================
-- Usage + Entitlements (Guest + Freemium + Passes)
-- =====================================================

-- Optional plan marker; keeps profile-level plan metadata simple.
alter table public.app_users
  add column if not exists account_plan text not null default 'free'
  check (account_plan in ('free', 'pro', 'enterprise'));

-- Guest usage bucket keyed by backend-issued anonymous key (cookie/device token hash).
-- This supports: generate without login, max 2 docs lifetime per anonymous key.
create table if not exists public.anonymous_generation_usage (
  id uuid primary key default gen_random_uuid(),
  anonymous_key text not null unique,
  docs_generated int not null default 0 check (docs_generated >= 0),
  first_used_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  converted_user_id uuid references public.app_users(id) on delete set null
);

create index if not exists idx_anonymous_generation_usage_converted_user
  on public.anonymous_generation_usage(converted_user_id);

-- User monthly freemium and pass balance.
create table if not exists public.user_entitlements (
  user_id uuid primary key references public.app_users(id) on delete cascade,
  freemium_docs_per_month int not null default 3 check (freemium_docs_per_month >= 0),
  freemium_docs_used int not null default 0 check (freemium_docs_used >= 0),
  freemium_cycle_start timestamptz not null default date_trunc('month', now()),
  pass_docs_balance int not null default 0 check (pass_docs_balance >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Existing projects that created this table before this update
-- should align default freemium quota to Starter plan (3/month).
alter table public.user_entitlements
  alter column freemium_docs_per_month set default 3;

drop trigger if exists trg_user_entitlements_updated_at on public.user_entitlements;
create trigger trg_user_entitlements_updated_at
before update on public.user_entitlements
for each row execute procedure public.set_updated_at();

-- Pass catalog: maps your "10 docs pass" products (usually tied to a Dodo one-time price).
create table if not exists public.pass_products (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  docs_per_unit int not null check (docs_per_unit > 0),
  price_amount bigint not null check (price_amount >= 0),
  currency text not null,
  dodo_product_id text unique references public.billing_products(dodo_product_id) on delete set null,
  dodo_price_id text unique references public.billing_prices(dodo_price_id) on delete set null,
  active boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.pass_products
  add column if not exists dodo_product_id text references public.billing_products(dodo_product_id) on delete set null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'pass_products_dodo_product_id_key'
  ) then
    alter table public.pass_products
      add constraint pass_products_dodo_product_id_key unique (dodo_product_id);
  end if;
end $$;

drop trigger if exists trg_pass_products_updated_at on public.pass_products;
create trigger trg_pass_products_updated_at
before update on public.pass_products
for each row execute procedure public.set_updated_at();

-- Seed v2 one-time pass catalog.
insert into public.pass_products (code, name, docs_per_unit, price_amount, currency, metadata, active)
values
  ('day-pass', 'Day Pass', 10, 400, 'usd', '{"validity_hours": 24, "window_type": "time_limited"}'::jsonb, true),
  ('week-pass', 'Week Pass', 40, 900, 'usd', '{"validity_hours": 168, "window_type": "time_limited"}'::jsonb, true),
  ('project-pass', 'Project Pass', 100, 1900, 'usd', '{"validity_hours": 720, "window_type": "time_limited"}'::jsonb, true),
  ('credit-pack', 'Credit Pack', 50, 1500, 'usd', '{"validity_hours": null, "window_type": "non_expiring"}'::jsonb, true)
on conflict (code) do update
set
  name = excluded.name,
  docs_per_unit = excluded.docs_per_unit,
  price_amount = excluded.price_amount,
  currency = excluded.currency,
  metadata = excluded.metadata,
  active = excluded.active;

-- Audit log for pass purchases and crediting.
create table if not exists public.pass_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  pass_product_id uuid not null references public.pass_products(id) on delete restrict,
  quantity int not null default 1 check (quantity > 0),
  docs_credited int not null check (docs_credited >= 0),
  docs_consumed int not null default 0 check (docs_consumed >= 0),
  expires_at timestamptz,
  dodo_payment_id text unique references public.billing_payments(dodo_payment_id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'credited', 'failed', 'refunded')),
  credited_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.pass_purchases
  add column if not exists docs_consumed int not null default 0 check (docs_consumed >= 0);
alter table public.pass_purchases
  add column if not exists expires_at timestamptz;

drop trigger if exists trg_pass_purchases_updated_at on public.pass_purchases;
create trigger trg_pass_purchases_updated_at
before update on public.pass_purchases
for each row execute procedure public.set_updated_at();

create index if not exists idx_pass_purchases_user on public.pass_purchases(user_id);
create index if not exists idx_pass_purchases_status on public.pass_purchases(status);
create index if not exists idx_pass_purchases_expires_at on public.pass_purchases(expires_at);

-- Fine-grained pass grants for time-limited and non-expiring passes.
create table if not exists public.user_pass_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  pass_product_id uuid not null references public.pass_products(id) on delete restrict,
  pass_purchase_id uuid references public.pass_purchases(id) on delete set null,
  docs_total int not null check (docs_total > 0),
  docs_remaining int not null check (docs_remaining >= 0),
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  status text not null default 'active' check (status in ('active', 'expired', 'depleted', 'revoked')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_user_pass_grants_updated_at on public.user_pass_grants;
create trigger trg_user_pass_grants_updated_at
before update on public.user_pass_grants
for each row execute procedure public.set_updated_at();

create index if not exists idx_user_pass_grants_user on public.user_pass_grants(user_id);
create index if not exists idx_user_pass_grants_active on public.user_pass_grants(user_id, status, expires_at);

-- Expire stale grants and recalculate aggregate balance.
create or replace function public.refresh_pass_balance(p_user_id uuid)
returns int
language plpgsql
as $$
declare
  v_balance int := 0;
begin
  update public.user_pass_grants
  set status = 'expired'
  where user_id = p_user_id
    and status = 'active'
    and expires_at is not null
    and expires_at <= now();

  update public.user_pass_grants
  set status = 'depleted'
  where user_id = p_user_id
    and status = 'active'
    and docs_remaining <= 0;

  select coalesce(sum(docs_remaining), 0) into v_balance
  from public.user_pass_grants
  where user_id = p_user_id
    and status = 'active'
    and docs_remaining > 0
    and (expires_at is null or expires_at > now());

  insert into public.user_entitlements (user_id, pass_docs_balance)
  values (p_user_id, v_balance)
  on conflict (user_id) do update
  set pass_docs_balance = excluded.pass_docs_balance;

  return v_balance;
end;
$$;

-- Consume pass docs from active grants in expiry order.
create or replace function public.consume_pass_credits(
  p_user_id uuid,
  p_docs_requested int
)
returns table (
  consumed boolean,
  remaining_pass_docs int
)
language plpgsql
as $$
declare
  v_available int := 0;
  v_remaining int := p_docs_requested;
  v_take int := 0;
  v_balance int := 0;
  v_grant record;
begin
  if p_docs_requested is null or p_docs_requested <= 0 then
    return query select false, 0;
    return;
  end if;

  perform public.refresh_pass_balance(p_user_id);

  select coalesce(sum(g.docs_remaining), 0) into v_available
  from public.user_pass_grants g
  where g.user_id = p_user_id
    and g.status = 'active'
    and g.docs_remaining > 0
    and (g.expires_at is null or g.expires_at > now());

  if v_available < p_docs_requested then
    select coalesce(pass_docs_balance, 0) into v_balance
    from public.user_entitlements
    where user_id = p_user_id
    for update;

    if v_balance >= p_docs_requested then
      update public.user_entitlements
      set pass_docs_balance = pass_docs_balance - p_docs_requested
      where user_id = p_user_id
      returning pass_docs_balance into v_balance;

      return query select true, v_balance;
      return;
    end if;

    return query select false, greatest(v_balance, 0);
    return;
  end if;

  for v_grant in
    select id, docs_remaining
    from public.user_pass_grants
    where user_id = p_user_id
      and status = 'active'
      and docs_remaining > 0
      and (expires_at is null or expires_at > now())
    order by coalesce(expires_at, 'infinity'::timestamptz), created_at
    for update
  loop
    exit when v_remaining <= 0;
    v_take := least(v_remaining, v_grant.docs_remaining);

    update public.user_pass_grants
    set docs_remaining = docs_remaining - v_take
    where id = v_grant.id;

    v_remaining := v_remaining - v_take;
  end loop;

  select public.refresh_pass_balance(p_user_id) into v_balance;

  if v_remaining = 0 then
    return query select true, v_balance;
  else
    return query select false, v_balance;
  end if;
end;
$$;

-- Generation audit trail (one row per generation request).
create table if not exists public.generation_usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.app_users(id) on delete set null,
  anonymous_key text,
  docs_requested int not null default 1 check (docs_requested > 0),
  access_mode text not null check (access_mode in ('guest_free', 'freemium', 'pass', 'subscription', 'denied')),
  allowed boolean not null,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists idx_generation_usage_events_user on public.generation_usage_events(user_id);
create index if not exists idx_generation_usage_events_anon on public.generation_usage_events(anonymous_key);
create index if not exists idx_generation_usage_events_created_at on public.generation_usage_events(created_at);

-- -----------------------------------------------------
-- Function: atomically consume generation credit
-- Call this from backend before /api/generate logic.
-- -----------------------------------------------------
create or replace function public.consume_generation_credit(
  p_docs_requested int default 1,
  p_user_id uuid default null,
  p_anonymous_key text default null
)
returns table (
  allowed boolean,
  access_mode text,
  reason text,
  remaining_free_docs int,
  remaining_pass_docs int
)
language plpgsql
as $$
declare
  v_now timestamptz := now();
  v_guest_limit int := 2;
  v_guest_used int := 0;
  v_subscribed boolean := false;
  v_ent public.user_entitlements%rowtype;
  v_cycle_start timestamptz;
  v_pass_result record;
begin
  if p_docs_requested is null or p_docs_requested <= 0 then
    return query select false, 'denied'::text, 'invalid_docs_requested'::text, 0, 0;
    return;
  end if;

  -- ----------------
  -- Guest flow
  -- ----------------
  if p_user_id is null then
    if p_anonymous_key is null or length(trim(p_anonymous_key)) = 0 then
      return query select false, 'denied'::text, 'missing_anonymous_key'::text, 0, 0;
      return;
    end if;

    insert into public.anonymous_generation_usage (anonymous_key, docs_generated, first_used_at, last_used_at)
    values (p_anonymous_key, 0, v_now, v_now)
    on conflict (anonymous_key) do update
      set last_used_at = excluded.last_used_at;

    update public.anonymous_generation_usage
    set docs_generated = docs_generated + p_docs_requested,
        last_used_at = v_now
    where anonymous_key = p_anonymous_key
      and docs_generated + p_docs_requested <= v_guest_limit
    returning docs_generated into v_guest_used;

    if found then
      insert into public.generation_usage_events (user_id, anonymous_key, docs_requested, access_mode, allowed, reason)
      values (null, p_anonymous_key, p_docs_requested, 'guest_free', true, 'guest_quota_ok');

      return query
      select true, 'guest_free'::text, 'ok'::text, greatest(v_guest_limit - v_guest_used, 0), 0;
      return;
    end if;

    select docs_generated into v_guest_used
    from public.anonymous_generation_usage
    where anonymous_key = p_anonymous_key;

    insert into public.generation_usage_events (user_id, anonymous_key, docs_requested, access_mode, allowed, reason)
    values (null, p_anonymous_key, p_docs_requested, 'denied', false, 'guest_quota_exceeded_login_required');

    return query
    select false, 'denied'::text, 'guest_quota_exceeded_login_required'::text, greatest(v_guest_limit - coalesce(v_guest_used, 0), 0), 0;
    return;
  end if;

  -- ----------------
  -- Logged-in flow
  -- ----------------
  select (
    exists (
      select 1
      from public.billing_subscriptions bs
      where bs.user_id = p_user_id
        and bs.status in ('active', 'trialing')
        and (bs.current_period_end is null or bs.current_period_end > v_now)
    )
    or exists (
      select 1
      from public.app_users au
      where au.id = p_user_id
        and au.is_subscribed = true
        and au.subscription_tier in ('solo', 'pro')
    )
  ) into v_subscribed;

  if v_subscribed then
    insert into public.generation_usage_events (user_id, anonymous_key, docs_requested, access_mode, allowed, reason)
    values (p_user_id, p_anonymous_key, p_docs_requested, 'subscription', true, 'subscription_active');

    return query select true, 'subscription'::text, 'ok'::text, null::int, null::int;
    return;
  end if;

  insert into public.user_entitlements (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  select * into v_ent
  from public.user_entitlements
  where user_id = p_user_id
  for update;

  v_cycle_start := date_trunc('month', v_now);
  if date_trunc('month', v_ent.freemium_cycle_start) <> v_cycle_start then
    update public.user_entitlements
    set freemium_cycle_start = v_cycle_start,
        freemium_docs_used = 0
    where user_id = p_user_id
    returning * into v_ent;
  end if;

  if v_ent.freemium_docs_used + p_docs_requested <= v_ent.freemium_docs_per_month then
    update public.user_entitlements
    set freemium_docs_used = freemium_docs_used + p_docs_requested
    where user_id = p_user_id
    returning * into v_ent;

    insert into public.generation_usage_events (user_id, anonymous_key, docs_requested, access_mode, allowed, reason)
    values (p_user_id, p_anonymous_key, p_docs_requested, 'freemium', true, 'freemium_quota_ok');

    return query
    select true, 'freemium'::text, 'ok'::text, greatest(v_ent.freemium_docs_per_month - v_ent.freemium_docs_used, 0), v_ent.pass_docs_balance;
    return;
  end if;

  select * into v_pass_result
  from public.consume_pass_credits(p_user_id, p_docs_requested);

  if coalesce(v_pass_result.consumed, false) then
    select * into v_ent
    from public.user_entitlements
    where user_id = p_user_id;

    insert into public.generation_usage_events (user_id, anonymous_key, docs_requested, access_mode, allowed, reason)
    values (p_user_id, p_anonymous_key, p_docs_requested, 'pass', true, 'pass_balance_ok');

    return query
    select true, 'pass'::text, 'ok'::text, greatest(v_ent.freemium_docs_per_month - v_ent.freemium_docs_used, 0), v_ent.pass_docs_balance;
    return;
  end if;

  insert into public.generation_usage_events (user_id, anonymous_key, docs_requested, access_mode, allowed, reason)
  values (p_user_id, p_anonymous_key, p_docs_requested, 'denied', false, 'no_quota_buy_pass_or_subscribe');

  return query
  select false, 'denied'::text, 'no_quota_buy_pass_or_subscribe'::text, greatest(v_ent.freemium_docs_per_month - v_ent.freemium_docs_used, 0), v_ent.pass_docs_balance;
  return;
end;
$$;

-- Apply pass credits after confirmed payment webhook.
create or replace function public.credit_pass_purchase(
  p_user_id uuid,
  p_pass_product_id uuid,
  p_quantity int,
  p_dodo_payment_id text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns public.pass_purchases
language plpgsql
as $$
declare
  v_product public.pass_products%rowtype;
  v_purchase public.pass_purchases%rowtype;
  v_grant public.user_pass_grants%rowtype;
  v_docs int;
  v_validity_hours int;
  v_expires_at timestamptz;
begin
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'quantity must be > 0';
  end if;

  select * into v_product
  from public.pass_products
  where id = p_pass_product_id
    and active = true;

  if not found then
    raise exception 'pass_product not found or inactive';
  end if;

  v_docs := v_product.docs_per_unit * p_quantity;

  v_validity_hours := null;
  if (v_product.metadata ? 'validity_hours') and coalesce(v_product.metadata->>'validity_hours', '') ~ '^[0-9]+$' then
    v_validity_hours := (v_product.metadata->>'validity_hours')::int;
  end if;

  if v_validity_hours is not null and v_validity_hours > 0 then
    v_expires_at := now() + make_interval(hours => v_validity_hours);
  else
    v_expires_at := null;
  end if;

  insert into public.user_entitlements (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  update public.user_entitlements
  set pass_docs_balance = pass_docs_balance + v_docs
  where user_id = p_user_id;

  insert into public.pass_purchases (
    user_id,
    pass_product_id,
    quantity,
    docs_credited,
    docs_consumed,
    expires_at,
    dodo_payment_id,
    status,
    credited_at,
    metadata
  )
  values (
    p_user_id,
    p_pass_product_id,
    p_quantity,
    v_docs,
    0,
    v_expires_at,
    p_dodo_payment_id,
    'credited',
    now(),
    coalesce(p_metadata, '{}'::jsonb)
  )
  returning * into v_purchase;

  insert into public.user_pass_grants (
    user_id,
    pass_product_id,
    pass_purchase_id,
    docs_total,
    docs_remaining,
    starts_at,
    expires_at,
    status,
    metadata
  )
  values (
    p_user_id,
    p_pass_product_id,
    v_purchase.id,
    v_docs,
    v_docs,
    now(),
    v_expires_at,
    'active',
    coalesce(p_metadata, '{}'::jsonb)
  )
  returning * into v_grant;

  perform public.refresh_pass_balance(p_user_id);

  return v_purchase;
end;
$$;

-- --------------------
-- RLS for new tables
-- --------------------
alter table public.user_entitlements enable row level security;
alter table public.pass_purchases enable row level security;
alter table public.generation_usage_events enable row level security;
alter table public.user_pass_grants enable row level security;

drop policy if exists "user_entitlements_select_own" on public.user_entitlements;
create policy "user_entitlements_select_own"
on public.user_entitlements for select
using (
  exists (
    select 1
    from public.app_users u
    where u.id = user_entitlements.user_id
      and u.auth_user_id = auth.uid()
  )
);

drop policy if exists "pass_purchases_select_own" on public.pass_purchases;
create policy "pass_purchases_select_own"
on public.pass_purchases for select
using (
  exists (
    select 1
    from public.app_users u
    where u.id = pass_purchases.user_id
      and u.auth_user_id = auth.uid()
  )
);

drop policy if exists "user_pass_grants_select_own" on public.user_pass_grants;
create policy "user_pass_grants_select_own"
on public.user_pass_grants for select
using (
  exists (
    select 1
    from public.app_users u
    where u.id = user_pass_grants.user_id
      and u.auth_user_id = auth.uid()
  )
);

drop policy if exists "generation_usage_events_select_own" on public.generation_usage_events;
create policy "generation_usage_events_select_own"
on public.generation_usage_events for select
using (
  user_id is not null
  and exists (
    select 1
    from public.app_users u
    where u.id = generation_usage_events.user_id
      and u.auth_user_id = auth.uid()
  )
);
