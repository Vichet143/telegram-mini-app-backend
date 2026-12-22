-- Courier and tracking details for shipped orders. Run in the Supabase SQL editor
-- before using "Send with a courier" in the admin screen. Safe to run more than once.
alter table public.orders
  add column if not exists delivery_company text check (char_length(delivery_company) <= 50),
  add column if not exists tracking_code    text check (char_length(tracking_code) <= 100),
  add column if not exists tracking_url     text check (char_length(tracking_url) <= 2048 and tracking_url ~* '^https://');
