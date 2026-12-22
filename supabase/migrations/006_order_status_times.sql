-- Records when each order reached each status, and adds "completed" (the
-- customer confirmed they have the parcel). Run in the Supabase SQL editor.
-- Safe to run more than once.
alter table public.orders
  add column if not exists status_times jsonb not null default '{}'::jsonb;

alter table public.orders drop constraint if exists orders_status_valid;
alter table public.orders add constraint orders_status_valid check (
  status in ('pending', 'paid', 'processing', 'shipped', 'delivered', 'completed', 'cancelled', 'refunded')
);

-- A trigger, so every change is stamped no matter which code made it.
create or replace function public.stamp_order_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    new.status_times = coalesce(new.status_times, '{}'::jsonb) || jsonb_build_object(new.status, now());
  end if;
  return new;
end;
$$;

drop trigger if exists orders_stamp_status on public.orders;
create trigger orders_stamp_status
  before insert or update on public.orders
  for each row execute function public.stamp_order_status();
