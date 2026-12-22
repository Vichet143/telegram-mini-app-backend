-- Fixes "Internal server error" when editing a category. The table was created
-- without updated_at, but the trigger from 001 sets that column on every update.
-- Run this in the Supabase SQL editor. Safe to run more than once.
alter table public.categories
  add column if not exists updated_at timestamptz not null default now();
