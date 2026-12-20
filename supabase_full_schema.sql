-- Qit'a TN (قطعة تونس) — Complete Unified Schema (Financial + Escrow + Auto-Outreach)
-- Ready to execute inside Supabase SQL Editor.

-- 1. Merchant Subscriptions (Managed manually by Admin)
create table if not exists public.merchant_subscriptions (
  merchant_id uuid primary key references auth.users(id) on delete cascade,
  tier text not null default 'trial' check (tier in ('trial', 'standard', 'pro')),
  credits_balance integer not null default 0 check (credits_balance >= 0),
  status text not null default 'active' check (status in ('active', 'expired', 'suspended')),
  expires_at timestamptz not null default (now() + interval '30 days'),
  updated_at timestamptz not null default now()
);

-- 2. D17 Manual Payment Requests
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references auth.users(id) on delete cascade,
  merchant_name text,
  plan_or_pack text not null check (plan_or_pack in ('standard_30d', 'pro_30d', 'credits_20')),
  amount_tnd numeric(10, 2) not null check (amount_tnd > 0),
  method text not null default 'd17' check (method = 'd17'),
  reference_number text not null,
  receipt_url text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_payments_status_created on public.payments(status, created_at desc);

-- 3. Escrow-Lite Orders (Inter-governorate safe sales via D17)
create table if not exists public.escrow_orders (
  id uuid primary key default gen_random_uuid(),
  offer_id text not null,
  request_id text,
  part_name text,
  reference_code text,
  buyer_phone text not null,
  buyer_name text,
  merchant_id uuid references auth.users(id) on delete set null,
  merchant_name text,
  part_price_tnd numeric(10, 2) not null check (part_price_tnd > 0),
  platform_fee_tnd numeric(10, 2) not null default 0 check (platform_fee_tnd >= 0),
  total_paid_tnd numeric(10, 2) not null check (total_paid_tnd > 0),
  buyer_d17_ref text,
  buyer_receipt_url text,
  status text not null default 'awaiting_payment' check (
    status in (
      'awaiting_payment',
      'funds_held',
      'shipped',
      'completed_released',
      'disputed',
      'refunded'
    )
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_escrow_status_created on public.escrow_orders(status, created_at desc);

-- 4. Outreach Prospects (Auto Parts & Ferraille Merchants Lead Pipeline)
create table if not exists public.prospects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  shop_name text not null,
  phone text not null,
  governorate text not null,
  specialty_brands text not null default 'Toutes marques',
  status text not null default 'new' check (
    status in ('new', 'invited', 'replied', 'registered', 'ignored')
  ),
  notes text,
  last_contacted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_prospects_status_created on public.prospects(status, created_at desc);

-- 5. Outreach Batch Logs
create table if not exists public.outreach_logs (
  id uuid primary key default gen_random_uuid(),
  channel text not null default 'webhook' check (channel in ('webhook', 'whatsapp', 'telegram')),
  recipients_count integer not null default 0,
  webhook_url text,
  template_snapshot text,
  delivery_status text not null default 'queued' check (delivery_status in ('sent', 'queued', 'failed')),
  error_message text,
  created_at timestamptz not null default now()
);

-- Atomic RPC to approve a D17 payment and extend subscription / add credits
create or replace function public.approve_payment(
  p_payment_id uuid,
  p_admin_email text default 'admin'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments%rowtype;
  v_sub public.merchant_subscriptions%rowtype;
  v_new_expiry timestamptz;
begin
  select * into v_payment
  from public.payments
  where id = p_payment_id
  for update;

  if not found then
    raise exception 'PAYMENT_NOT_FOUND';
  end if;

  if v_payment.status <> 'pending' then
    raise exception 'PAYMENT_ALREADY_REVIEWED';
  end if;

  insert into public.merchant_subscriptions (merchant_id, tier, credits_balance, status, expires_at)
  values (v_payment.merchant_id, 'trial', 0, 'active', now())
  on conflict (merchant_id) do nothing;

  select * into v_sub
  from public.merchant_subscriptions
  where merchant_id = v_payment.merchant_id
  for update;

  if v_payment.plan_or_pack = 'standard_30d' then
    v_new_expiry := greatest(v_sub.expires_at, now()) + interval '30 days';
    update public.merchant_subscriptions
    set tier = 'standard',
        status = 'active',
        expires_at = v_new_expiry,
        updated_at = now()
    where merchant_id = v_payment.merchant_id;
  elsif v_payment.plan_or_pack = 'pro_30d' then
    v_new_expiry := greatest(v_sub.expires_at, now()) + interval '30 days';
    update public.merchant_subscriptions
    set tier = 'pro',
        status = 'active',
        expires_at = v_new_expiry,
        updated_at = now()
    where merchant_id = v_payment.merchant_id;
  elsif v_payment.plan_or_pack = 'credits_20' then
    update public.merchant_subscriptions
    set credits_balance = credits_balance + 20,
        status = 'active',
        updated_at = now()
    where merchant_id = v_payment.merchant_id;
  end if;

  update public.payments
  set status = 'approved',
      reviewed_by = p_admin_email,
      reviewed_at = now()
  where id = p_payment_id;

  return jsonb_build_object(
    'ok', true,
    'payment_id', p_payment_id,
    'merchant_id', v_payment.merchant_id,
    'plan_or_pack', v_payment.plan_or_pack
  );
end;
$$;

-- Row Level Security (Enable on all 5 tables)
alter table public.merchant_subscriptions enable row level security;
alter table public.payments enable row level security;
alter table public.escrow_orders enable row level security;
alter table public.prospects enable row level security;
alter table public.outreach_logs enable row level security;

-- Basic authenticated policies (tighten admin email claim in production)
create policy "Merchants read own subscription"
  on public.merchant_subscriptions for select
  using (auth.uid() = merchant_id);

create policy "Merchants read own payments"
  on public.payments for select
  using (auth.uid() = merchant_id);

create policy "Merchants submit own D17 payment"
  on public.payments for insert
  with check (auth.uid() = merchant_id);

create policy "Parties read own escrow orders"
  on public.escrow_orders for select
  using (auth.uid() = merchant_id);

create policy "Authenticated users create escrow orders"
  on public.escrow_orders for insert
  with check (true);

-- 6. Single-Row Live Platform Settings (synced with Admin > Platform Settings)
create table if not exists public.app_settings (
  id integer primary key default 1 check (id = 1),
  admin_d17_phone text default '',
  admin_edinar_card text default '',
  admin_account_name text default 'Qit''a TN - Admin',
  escrow_fee_percent numeric(5,2) default 5,
  whatsapp_number text default '',
  telegram_handle text default '@Katounsi',
  ntfy_topic text default 'qita-tn-d17-alerts',
  outreach_webhook_url text default '',
  updated_at timestamptz not null default now()
);

insert into public.app_settings (id) values (1) on conflict (id) do nothing;

alter table public.app_settings enable row level security;

create policy "public_read_app_settings"
  on public.app_settings for select
  using (true);

