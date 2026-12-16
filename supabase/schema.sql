-- Qit'a TN (قطعة تونس) — Complete Supabase PostgreSQL Schema & Row Level Security
-- Run this SQL inside your Supabase Dashboard -> SQL Editor

create extension if not exists "pgcrypto";

-- 1. Authorized Admin Whitelist (matches Supabase Auth email)
create table if not exists public.admin_users (
  email text primary key,
  created_at timestamptz not null default now()
);

-- Replace or add your Admin email:
insert into public.admin_users (email)
values ('nouailikamel99@gmail.com')
on conflict (email) do nothing;

-- 2. Merchants (Dealers & Ferraille across 24 Tunisian Governorates)
create table if not exists public.merchants (
  id text primary key,
  owner_user_id uuid references auth.users(id) on delete set null,
  name_ar text not null,
  name_fr text not null,
  type text not null check (type in ('dealer', 'ferraille', 'hybrid')),
  governorate_id text not null,
  district_ar text not null,
  district_fr text not null,
  specialties text[] not null default '{}',
  phone text not null,
  whatsapp text not null,
  matricule_fiscal text not null,
  verification_status text not null default 'pending' check (verification_status in ('verified', 'pending', 'revoked')),
  tier text not null default 'standard' check (tier in ('pro', 'standard')),
  trust_score numeric(2,1) not null default 4.5,
  completed_deals integer not null default 0,
  avg_response_minutes integer not null default 15,
  joined_date date not null default current_date,
  created_at timestamptz not null default now()
);

-- 3. Buyer / Mechanic Part Requests (No mandatory login to submit)
create table if not exists public.part_requests (
  id text primary key,
  reference_code text not null unique,
  brand_id text not null,
  model text not null,
  year integer not null,
  fuel_type text not null check (fuel_type in ('essence', 'diesel', 'hybrid', 'electric')),
  engine_spec text default '',
  part_name text not null,
  description text default '',
  vin text,
  photo_url text,
  preferred_condition text not null default 'any' check (preferred_condition in ('any', 'oem_new', 'aftermarket_new', 'used_ferraille')),
  governorate_id text not null,
  buyer_name text not null,
  buyer_role text not null default 'owner' check (buyer_role in ('owner', 'mechanic')),
  buyer_phone text not null,
  status text not null default 'open' check (status in ('open', 'awarded', 'closed')),
  accepted_quote_id text,
  created_at timestamptz not null default now()
);

-- 4. Merchant Structured Quotes
create table if not exists public.part_quotes (
  id text primary key,
  request_id text not null references public.part_requests(id) on delete cascade,
  merchant_id text not null references public.merchants(id) on delete cascade,
  price_tnd integer not null check (price_tnd > 0),
  condition text not null check (condition in ('oem_new', 'aftermarket_new', 'used_ferraille')),
  part_brand text not null,
  warranty_days integer not null default 0,
  delivery_option text not null check (delivery_option in ('nationwide_24h', 'same_day_local', 'store_pickup')),
  delivery_fee_tnd integer not null default 0,
  notes_ar text default '',
  notes_fr text default '',
  stock_photo_url text,
  created_at timestamptz not null default now()
);

-- 5. Admin-Only Promotional Links & Ad Campaigns
create table if not exists public.ad_campaigns (
  id text primary key,
  title_ar text not null,
  title_fr text not null,
  subtitle_ar text not null default '',
  subtitle_fr text not null default '',
  image_url text not null,
  target_url text not null,
  placement text not null default 'paused' check (placement in ('buyer_banner', 'quotes_banner', 'paused')),
  utm_campaign text not null default 'launch_tn',
  clicks integer not null default 0,
  created_at timestamptz not null default now()
);

-- 6. Platform Launch & Monetization Settings (Admin-Controlled)
create table if not exists public.platform_settings (
  id integer primary key default 1 check (id = 1),
  monetization jsonb not null,
  updated_at timestamptz not null default now()
);

-- Helper function checking whether current Supabase user is Admin
create or replace function public.is_qita_admin()
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from public.admin_users
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- Enable Row Level Security
alter table public.admin_users enable row level security;
alter table public.merchants enable row level security;
alter table public.part_requests enable row level security;
alter table public.part_quotes enable row level security;
alter table public.ad_campaigns enable row level security;
alter table public.platform_settings enable row level security;

-- Policies: Merchants
drop policy if exists "Public read merchants" on public.merchants;
create policy "Public read merchants" on public.merchants for select using (true);
drop policy if exists "Admin manage merchants" on public.merchants;
create policy "Admin manage merchants" on public.merchants for all using (public.is_qita_admin());

-- Policies: Part Requests (Buyers can submit without login)
drop policy if exists "Public read part requests" on public.part_requests;
create policy "Public read part requests" on public.part_requests for select using (true);
drop policy if exists "Public insert part requests" on public.part_requests;
create policy "Public insert part requests" on public.part_requests for insert with check (true);
drop policy if exists "Public accept quote on request" on public.part_requests;
create policy "Public accept quote on request" on public.part_requests for update using (true);

-- Policies: Part Quotes
drop policy if exists "Public read part quotes" on public.part_quotes;
create policy "Public read part quotes" on public.part_quotes for select using (true);
drop policy if exists "Insert part quotes" on public.part_quotes;
create policy "Insert part quotes" on public.part_quotes for insert with check (true);

-- Policies: Ad Campaigns (Read active placements publicly, manage strictly by Admin)
drop policy if exists "Public read active ads" on public.ad_campaigns;
create policy "Public read active ads" on public.ad_campaigns for select using (placement <> 'paused' or public.is_qita_admin());
drop policy if exists "Admin manage ads" on public.ad_campaigns;
create policy "Admin manage ads" on public.ad_campaigns for all using (public.is_qita_admin());

-- Policies: Platform Settings (Strictly Admin-only)
drop policy if exists "Admin manage settings" on public.platform_settings;
create policy "Admin manage settings" on public.platform_settings for all using (public.is_qita_admin());

-- Storage Bucket for Part Photos
insert into storage.buckets (id, name, public)
values ('part-photos', 'part-photos', true)
on conflict (id) do nothing;

drop policy if exists "Public view part photos" on storage.objects;
create policy "Public view part photos"
  on storage.objects for select
  using (bucket_id = 'part-photos');

drop policy if exists "Public upload part photos" on storage.objects;
create policy "Public upload part photos"
  on storage.objects for insert
  with check (bucket_id = 'part-photos');
