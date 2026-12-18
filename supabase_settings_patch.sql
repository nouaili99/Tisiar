-- Qit'a TN (قطعة تونس) — Single-Row Live Platform Settings Patch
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
-- Allow public read for contact/payment display (adjust write policy to admin role in production)
create policy "public_read_app_settings" on public.app_settings for select using (true);
