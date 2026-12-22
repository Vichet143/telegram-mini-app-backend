-- Home screen banners edited from the admin screen.
-- Run in the Supabase SQL editor. Safe to run more than once.
create table if not exists public.banners (
  id         bigint generated always as identity primary key,
  image_url  text        not null check (char_length(image_url) <= 2048 and image_url ~* '^https://'),
  title      text        not null default '' check (char_length(title) <= 60),
  subtitle   text        not null default '' check (char_length(subtitle) <= 120),
  created_at timestamptz not null default now()
);

-- Only the backend (service_role key) may read or write, like the other tables.
alter table public.banners enable row level security;
alter table public.banners force row level security;
revoke all on table public.banners from anon, authenticated;
revoke all on sequence public.banners_id_seq from anon, authenticated;
