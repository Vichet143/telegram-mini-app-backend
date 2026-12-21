-- Categories table for the Telegram mini app.
-- Run this in the Supabase SQL editor (or via the Supabase CLI) yourself.

create table if not exists public.categories (
  id          bigint generated always as identity primary key,
  name        text        not null,
  description text        not null,
  image_url   text        not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  -- Data integrity enforced by the database, not only by the API.
  constraint categories_name_len        check (char_length(btrim(name)) between 1 and 100),
  constraint categories_description_len check (char_length(btrim(description)) between 1 and 1000),
  constraint categories_image_url_len   check (char_length(image_url) <= 2048),
  constraint categories_image_url_https check (image_url ~* '^https://')
);

-- Category names are unique (case-insensitive).
create unique index if not exists categories_name_unique_idx
  on public.categories (lower(btrim(name)));

-- getAll() orders by created_at desc.
create index if not exists categories_created_at_idx
  on public.categories (created_at desc);

-- Keep updated_at correct no matter who writes the row.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists categories_set_updated_at on public.categories;
create trigger categories_set_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Security
-- ---------------------------------------------------------------------------
-- Row Level Security ON with NO policies = the public anon/authenticated keys
-- (which ship inside the mini app) cannot read or write anything directly.
-- Only this backend can, because the service_role key bypasses RLS.
alter table public.categories enable row level security;
alter table public.categories force row level security;

-- Belt and braces: also remove table privileges from the public roles.
revoke all on table public.categories from anon, authenticated;
revoke all on sequence public.categories_id_seq from anon, authenticated;
