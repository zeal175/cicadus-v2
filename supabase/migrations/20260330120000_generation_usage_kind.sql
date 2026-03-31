-- Per-kind free-tier tracking for research vs citation tree jobs (see lib/billing/billingCore.js).

alter table public.generation_usage_events
  add column if not exists usage_kind text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'generation_usage_events_usage_kind_check'
  ) then
    alter table public.generation_usage_events
      add constraint generation_usage_events_usage_kind_check
      check (usage_kind is null or usage_kind in ('research', 'citation_tree'));
  end if;
end $$;

create index if not exists idx_generation_usage_events_user_kind_freemium
  on public.generation_usage_events (user_id, usage_kind, created_at)
  where access_mode = 'freemium' and allowed = true;
