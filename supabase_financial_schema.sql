-- 1. Subscriptions (Managed manually by Admin)
create table if not exists public.merchant_subscriptions (
  merchant_id uuid primary key references auth.users(id) on delete cascade,
  tier text not null default 'trial' check (tier in ('trial', 'standard', 'pro')),
  credits_balance integer not null default 0 check (credits_balance >= 0),
  status text not null default 'active' check (status in ('active', 'expired', 'suspended')),
  expires_at timestamptz not null default (now() + interval '30 days'),
  updated_at timestamptz not null default now()
);

-- 2. D17 Payments Queue (Subscriptions & Credits)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references auth.users(id) on delete cascade,
  plan_or_pack text not null, -- 'standard_30d' | 'pro_30d' | 'credits_20'
  amount_tnd numeric(10,2) not null check (amount_tnd > 0),
  method text not null default 'd17' check (method = 'd17'),
  reference_number text not null,
  receipt_url text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

-- 3. Safe Sales Escrow Orders (D17 Intermediary)
create table if not exists public.escrow_orders (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null,
  buyer_phone text not null,
  merchant_id uuid not null references auth.users(id),
  part_price_tnd numeric(10,2) not null check (part_price_tnd > 0),
  platform_fee_tnd numeric(10,2) not null default 0,
  total_paid_tnd numeric(10,2) not null,
  buyer_d17_ref text,
  buyer_receipt_url text,
  status text not null default 'awaiting_payment'
    check (status in ('awaiting_payment', 'funds_held', 'shipped', 'completed_released', 'disputed', 'refunded')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Atomic Admin Approval Function for D17 Subscriptions/Credits
create or replace function public.approve_payment(p_payment_id uuid, p_admin_id uuid)
returns void language plpgsql security definer as $$
declare
  v_pay public.payments%rowtype;
begin
  select * into v_pay from public.payments where id = p_payment_id and status = 'pending' for update;
  if not found then
    raise exception 'Payment not found or already processed';
  end if;

  update public.payments
  set status = 'approved', reviewed_by = p_admin_id, reviewed_at = now()
  where id = p_payment_id;

  insert into public.merchant_subscriptions (merchant_id, tier, credits_balance, status, expires_at)
  values (v_pay.merchant_id, 'trial', 0, 'active', now() + interval '30 days')
  on conflict (merchant_id) do nothing;

  if v_pay.plan_or_pack = 'credits_20' then
    update public.merchant_subscriptions
    set credits_balance = credits_balance + 20, status = 'active', updated_at = now()
    where merchant_id = v_pay.merchant_id;
  elsif v_pay.plan_or_pack = 'pro_30d' then
    update public.merchant_subscriptions
    set tier = 'pro', status = 'active', expires_at = greatest(expires_at, now()) + interval '30 days', updated_at = now()
    where merchant_id = v_pay.merchant_id;
  else
    update public.merchant_subscriptions
    set tier = 'standard', status = 'active', expires_at = greatest(expires_at, now()) + interval '30 days', updated_at = now()
    where merchant_id = v_pay.merchant_id;
  end if;
end;
$$;

alter table public.merchant_subscriptions enable row level security;
alter table public.payments enable row level security;
alter table public.escrow_orders enable row level security;

create policy "merchants_read_own_sub" on public.merchant_subscriptions for select using (auth.uid() = merchant_id);
create policy "merchants_read_own_payments" on public.payments for select using (auth.uid() = merchant_id);
create policy "merchants_insert_own_payments" on public.payments for insert with check (auth.uid() = merchant_id and status = 'pending');
