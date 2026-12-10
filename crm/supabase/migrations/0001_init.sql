-- Sales agency CRM: initial schema
-- Run once in the Supabase SQL editor (or `supabase db push`).
-- Money is stored in GBP pence-free numeric(12,2). Amounts exclude ad spend and VAT.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('pending', 'admin', 'client');

create type public.deal_stage as enum (
  'interested',
  'discovery_booked',
  'discovery_held',
  'proposal_sent',
  'negotiation',
  'closed_won',
  'closed_lost'
);

create type public.exclusion_status as enum (
  'cleared',            -- client confirmed (or 5-day objection window passed)
  'disputed',           -- client objected; attribution unresolved
  'on_exclusion_list'   -- client already knew them: not ours
);

create type public.outreach_channel as enum (
  'email', 'linkedin', 'phone', 'referral', 'event', 'inbound', 'other'
);

create type public.activity_type as enum (
  'email', 'linkedin', 'call', 'meeting', 'note'
);

create type public.deal_source as enum (
  'agency',   -- we sourced it (prospect registered to us)
  'client'    -- client brought it; we only helped close
);

-- ---------------------------------------------------------------------------
-- Clients: the paid media agencies we sell for
-- ---------------------------------------------------------------------------
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  founder_name text,
  founder_email text,
  default_commission_rate numeric(5,2) not null default 20.00,
  commission_floor numeric(5,2) not null default 15.00,
  commission_months int not null default 12,
  tail_months int not null default 6,
  objection_window_days int not null default 5,
  agreement_start date,
  agreement_end date,          -- set when the agreement is terminated
  notes text,
  created_at timestamptz not null default now(),
  constraint rate_bounds check (
    commission_floor between 0 and 100
    and default_commission_rate between commission_floor and 100
  )
);

-- ---------------------------------------------------------------------------
-- Users: one profile per Supabase auth user
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  role public.user_role not null default 'pending',
  client_id uuid references public.clients(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint client_role_needs_client check (role <> 'client' or client_id is not null)
);

-- New sign-ups get a 'pending' profile with no access until an admin sets a role.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Helpers used by row-level security
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.my_client_id()
returns uuid language sql stable security definer set search_path = public as $$
  select client_id from public.profiles where id = auth.uid() and role = 'client';
$$;

-- ---------------------------------------------------------------------------
-- Prospects (companies) and registration
-- ---------------------------------------------------------------------------
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete restrict,
  name text not null,
  website text,
  industry text,
  outreach_channel public.outreach_channel,
  -- Registration = first logged outreach. Set automatically from activities;
  -- this is the attribution evidence.
  registered_at timestamptz,
  exclusion_status public.exclusion_status not null default 'cleared',
  exclusion_note text,
  notes text,
  created_at timestamptz not null default now()
);
create index on public.companies (client_id);
create unique index companies_client_name_uq on public.companies (client_id, lower(name));

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  full_name text not null,
  job_title text,
  email text,
  phone text,
  linkedin_url text,
  created_at timestamptz not null default now()
);
create index on public.contacts (company_id);

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete set null,
  type public.activity_type not null,
  occurred_at timestamptz not null default now(),
  summary text not null,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.activities (company_id, occurred_at);

-- Registration date = earliest outreach activity (notes don't count).
create or replace function public.sync_registration()
returns trigger language plpgsql security definer set search_path = public as $$
declare cid uuid := coalesce(new.company_id, old.company_id);
begin
  update public.companies c
     set registered_at = (
       select min(a.occurred_at) from public.activities a
        where a.company_id = cid and a.type <> 'note')
   where c.id = cid;
  return null;
end $$;

create trigger activities_sync_registration
  after insert or update or delete on public.activities
  for each row execute function public.sync_registration();

-- ---------------------------------------------------------------------------
-- Deals
-- ---------------------------------------------------------------------------
create table public.deals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  client_id uuid not null references public.clients(id) on delete restrict,
  primary_contact_id uuid references public.contacts(id) on delete set null,
  name text not null,
  stage public.deal_stage not null default 'interested',
  source public.deal_source not null default 'agency',
  lost_reason text,
  monthly_fee_gbp numeric(12,2),           -- management fee only, excl. ad spend & VAT
  commission_rate numeric(5,2),            -- defaults from client
  first_payment_date date,                 -- commission period starts here
  expected_close_date date,
  closed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lost_needs_reason check (stage <> 'closed_lost' or coalesce(trim(lost_reason), '') <> '')
);
create index on public.deals (client_id, stage);

create table public.deal_stage_history (
  id bigint generated always as identity primary key,
  deal_id uuid not null references public.deals(id) on delete cascade,
  from_stage public.deal_stage,
  to_stage public.deal_stage not null,
  changed_at timestamptz not null default now(),
  changed_by uuid default auth.uid()
);
create index on public.deal_stage_history (deal_id, changed_at);

create or replace function public.deals_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare cl public.clients;
begin
  -- Deal must belong to the same client as its company
  select c.client_id into new.client_id from public.companies c where c.id = new.company_id;
  select * into cl from public.clients where id = new.client_id;

  if new.commission_rate is null then
    new.commission_rate := cl.default_commission_rate;
  end if;
  if new.commission_rate < cl.commission_floor or new.commission_rate > 100 then
    raise exception 'Commission rate % is outside the allowed range (floor %)',
      new.commission_rate, cl.commission_floor;
  end if;

  if new.stage in ('closed_won', 'closed_lost')
     and (tg_op = 'INSERT' or old.stage is distinct from new.stage) then
    new.closed_at := now();
  elsif new.stage not in ('closed_won', 'closed_lost') then
    new.closed_at := null;
  end if;

  new.updated_at := now();
  return new;
end $$;

create trigger deals_before_write
  before insert or update on public.deals
  for each row execute function public.deals_before_write();

create or replace function public.deals_log_stage()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or old.stage is distinct from new.stage then
    insert into public.deal_stage_history (deal_id, from_stage, to_stage)
    values (new.id, case when tg_op = 'UPDATE' then old.stage end, new.stage);
  end if;
  return null;
end $$;

create trigger deals_log_stage
  after insert or update on public.deals
  for each row execute function public.deals_log_stage();

-- ---------------------------------------------------------------------------
-- Payments: one row per retainer payment the client actually collected
-- ---------------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete restrict,
  invoice_ref text,
  service_month date not null,             -- month the retainer covers (1st of month)
  amount_collected_gbp numeric(12,2) not null check (amount_collected_gbp >= 0),
  collected_on date not null,              -- date client received the money
  commission_paid_on date,                 -- date client paid us
  commission_paid_gbp numeric(12,2),
  notes text,
  created_at timestamptz not null default now()
);
create index on public.payments (deal_id, collected_on);

-- ---------------------------------------------------------------------------
-- Views (security_invoker so RLS of the caller applies)
-- ---------------------------------------------------------------------------
create view public.payment_commissions with (security_invoker = true) as
select
  p.*,
  d.client_id,
  d.name as deal_name,
  d.commission_rate,
  d.first_payment_date,
  (date_trunc('month', d.first_payment_date) + make_interval(months => cl.commission_months) - interval '1 day')::date as commission_period_end,
  -- Commission applies only to service months inside the 12-month window
  -- that starts with the month of the first payment.
  (d.first_payment_date is not null
     and p.service_month >= date_trunc('month', d.first_payment_date)
     and p.service_month < date_trunc('month', d.first_payment_date) + make_interval(months => cl.commission_months))
     as in_commission_period,
  case when d.first_payment_date is not null
        and p.service_month >= date_trunc('month', d.first_payment_date)
        and p.service_month < date_trunc('month', d.first_payment_date) + make_interval(months => cl.commission_months)
       then round(p.amount_collected_gbp * d.commission_rate / 100, 2)
       else 0 end as commission_due_gbp,
  (p.collected_on + 14) as commission_due_by
from public.payments p
join public.deals d on d.id = p.deal_id
join public.clients cl on cl.id = d.client_id;

create view public.deal_summary with (security_invoker = true) as
select
  d.*,
  co.name as company_name,
  co.registered_at,
  co.exclusion_status,
  (date_trunc('month', d.first_payment_date) + make_interval(months => cl.commission_months) - interval '1 day')::date as commission_period_end,
  coalesce(sum(pc.amount_collected_gbp), 0) as collected_to_date_gbp,
  coalesce(sum(pc.commission_due_gbp), 0) as commission_earned_gbp,
  coalesce(sum(pc.commission_paid_gbp), 0) as commission_paid_gbp,
  coalesce(sum(pc.commission_due_gbp), 0) - coalesce(sum(pc.commission_paid_gbp), 0) as commission_outstanding_gbp
from public.deals d
join public.companies co on co.id = d.company_id
join public.clients cl on cl.id = d.client_id
left join public.payment_commissions pc on pc.deal_id = d.id
group by d.id, co.id, cl.id;

-- Registrations: prospects registered to us and how long protection lasts.
create view public.registrations with (security_invoker = true) as
select
  co.id as company_id,
  co.client_id,
  co.name,
  co.registered_at,
  co.outreach_channel,
  co.exclusion_status,
  (co.registered_at + make_interval(days => cl.objection_window_days)) as objection_window_ends,
  case when cl.agreement_end is null then null
       else (cl.agreement_end + make_interval(months => cl.tail_months))::date end as protected_until,
  (co.registered_at is not null
     and co.exclusion_status <> 'on_exclusion_list'
     and (cl.agreement_end is null
          or current_date <= cl.agreement_end + make_interval(months => cl.tail_months)))
    as is_protected
from public.companies co
join public.clients cl on cl.id = co.client_id;

-- ---------------------------------------------------------------------------
-- Row-level security
--   admin  : full read/write
--   client : read-only, only rows for their own client_id
--   pending: nothing
-- ---------------------------------------------------------------------------
alter table public.clients            enable row level security;
alter table public.profiles           enable row level security;
alter table public.companies          enable row level security;
alter table public.contacts           enable row level security;
alter table public.activities         enable row level security;
alter table public.deals              enable row level security;
alter table public.deal_stage_history enable row level security;
alter table public.payments           enable row level security;

create policy admin_all on public.clients            for all using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.profiles           for all using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.companies          for all using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.contacts           for all using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.activities         for all using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.deals              for all using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.deal_stage_history for all using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.payments           for all using (public.is_admin()) with check (public.is_admin());

create policy own_profile_read on public.profiles for select using (id = auth.uid());

create policy client_read on public.clients   for select using (id = public.my_client_id());
create policy client_read on public.companies for select using (client_id = public.my_client_id());
create policy client_read on public.deals     for select using (client_id = public.my_client_id());
create policy client_read on public.contacts  for select using (
  exists (select 1 from public.companies c where c.id = company_id and c.client_id = public.my_client_id()));
create policy client_read on public.activities for select using (
  exists (select 1 from public.companies c where c.id = company_id and c.client_id = public.my_client_id()));
create policy client_read on public.deal_stage_history for select using (
  exists (select 1 from public.deals d where d.id = deal_id and d.client_id = public.my_client_id()));
create policy client_read on public.payments for select using (
  exists (select 1 from public.deals d where d.id = deal_id and d.client_id = public.my_client_id()));

-- Anonymous visitors get nothing
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
