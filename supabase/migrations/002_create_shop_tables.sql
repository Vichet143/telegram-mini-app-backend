-- Shop tables: products, variants, images, users, cart, orders, payments.
-- Requires 001_create_categories.sql (uses public.set_updated_at and public.categories).
-- Run this yourself in the Supabase SQL editor (or via the Supabase CLI).

-- ---------------------------------------------------------------------------
-- products
-- ---------------------------------------------------------------------------
create table if not exists public.products (
  id          bigint generated always as identity primary key,
  category_id bigint        not null references public.categories (id) on delete restrict,
  name        text          not null,
  description text          not null default '',
  price       numeric(12,2) not null,
  is_active   boolean       not null default true,
  created_at  timestamptz   not null default now(),
  updated_at  timestamptz   not null default now(),

  constraint products_name_len        check (char_length(btrim(name)) between 1 and 200),
  constraint products_description_len check (char_length(description) <= 5000),
  constraint products_price_range     check (price >= 0 and price <= 9999999999.99)
);
create index if not exists products_category_id_idx on public.products (category_id);
create index if not exists products_active_created_idx
  on public.products (created_at desc) where is_active;

-- ---------------------------------------------------------------------------
-- product_variants  (size / color / sku / stock)
-- ---------------------------------------------------------------------------
create table if not exists public.product_variants (
  id             bigint generated always as identity primary key,
  product_id     bigint      not null references public.products (id) on delete cascade,
  size           text,
  color          text,
  sku            text        not null,
  stock_quantity integer     not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),

  constraint variants_sku_len   check (char_length(btrim(sku)) between 1 and 64),
  constraint variants_size_len  check (size  is null or char_length(size)  <= 50),
  constraint variants_color_len check (color is null or char_length(color) <= 50),
  -- Stock can never go negative: prevents overselling at the database level.
  constraint variants_stock_nonneg check (stock_quantity >= 0)
);
create unique index if not exists product_variants_sku_unique_idx
  on public.product_variants (lower(btrim(sku)));
-- A product cannot have the same size+color twice.
create unique index if not exists product_variants_combo_unique_idx
  on public.product_variants (product_id, coalesce(lower(size), ''), coalesce(lower(color), ''));
create index if not exists product_variants_product_id_idx
  on public.product_variants (product_id);

-- ---------------------------------------------------------------------------
-- product_images
-- ---------------------------------------------------------------------------
create table if not exists public.product_images (
  id         bigint generated always as identity primary key,
  product_id bigint      not null references public.products (id) on delete cascade,
  image_url  text        not null,
  is_primary boolean     not null default false,
  created_at timestamptz not null default now(),

  constraint product_images_url_len   check (char_length(image_url) <= 2048),
  constraint product_images_url_https check (image_url ~* '^https://')
);
create index if not exists product_images_product_id_idx
  on public.product_images (product_id);
-- At most one primary image per product.
create unique index if not exists product_images_one_primary_idx
  on public.product_images (product_id) where is_primary;

-- ---------------------------------------------------------------------------
-- users  (Telegram accounts)
-- ---------------------------------------------------------------------------
create table if not exists public.users (
  id          bigint generated always as identity primary key,
  telegram_id bigint      not null,
  first_name  text        not null,
  username    text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint users_telegram_id_positive check (telegram_id > 0),
  constraint users_first_name_len       check (char_length(btrim(first_name)) between 1 and 128),
  constraint users_username_len         check (username is null or char_length(username) <= 64)
);
create unique index if not exists users_telegram_id_unique_idx
  on public.users (telegram_id);

-- ---------------------------------------------------------------------------
-- cart_items  (one row per user + variant; this is the cart)
-- ---------------------------------------------------------------------------
create table if not exists public.cart_items (
  id         bigint generated always as identity primary key,
  user_id    bigint      not null references public.users (id) on delete cascade,
  variant_id bigint      not null references public.product_variants (id) on delete cascade,
  quantity   integer     not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint cart_items_quantity_range check (quantity between 1 and 99),
  constraint cart_items_user_variant_unique unique (user_id, variant_id)
);
create index if not exists cart_items_variant_id_idx on public.cart_items (variant_id);

-- ---------------------------------------------------------------------------
-- orders / order_items
-- ---------------------------------------------------------------------------
create table if not exists public.orders (
  id           bigint generated always as identity primary key,
  user_id      bigint        not null references public.users (id) on delete restrict,
  total_amount numeric(12,2) not null,
  status       text          not null default 'pending',
  created_at   timestamptz   not null default now(),
  updated_at   timestamptz   not null default now(),

  constraint orders_total_nonneg check (total_amount >= 0),
  constraint orders_status_valid check (
    status in ('pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded')
  )
);
create index if not exists orders_user_id_idx on public.orders (user_id, created_at desc);
create index if not exists orders_status_idx  on public.orders (status);

create table if not exists public.order_items (
  id         bigint generated always as identity primary key,
  order_id   bigint        not null references public.orders (id) on delete cascade,
  variant_id bigint        not null references public.product_variants (id) on delete restrict,
  quantity   integer       not null,
  -- Price at the time of purchase. Later price changes must not rewrite history.
  unit_price numeric(12,2) not null,
  created_at timestamptz   not null default now(),

  constraint order_items_quantity_range check (quantity between 1 and 99),
  constraint order_items_price_nonneg   check (unit_price >= 0)
);
create index if not exists order_items_order_id_idx   on public.order_items (order_id);
create index if not exists order_items_variant_id_idx on public.order_items (variant_id);

-- ---------------------------------------------------------------------------
-- payments
-- ---------------------------------------------------------------------------
create table if not exists public.payments (
  id             bigint generated always as identity primary key,
  order_id       bigint        not null references public.orders (id) on delete restrict,
  amount         numeric(12,2) not null,
  payment_method text          not null,
  status         text          not null default 'pending',
  created_at     timestamptz   not null default now(),
  updated_at     timestamptz   not null default now(),

  constraint payments_amount_positive check (amount > 0),
  constraint payments_method_len      check (char_length(btrim(payment_method)) between 1 and 50),
  constraint payments_status_valid    check (status in ('pending', 'completed', 'failed', 'refunded'))
);
create index if not exists payments_order_id_idx on public.payments (order_id);
-- An order can be successfully paid only once (blocks double-charging).
create unique index if not exists payments_one_completed_per_order_idx
  on public.payments (order_id) where status = 'completed';

-- ---------------------------------------------------------------------------
-- updated_at triggers (function created in 001)
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['products', 'product_variants', 'users', 'cart_items', 'orders', 'payments']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_set_updated_at', t);
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      t || '_set_updated_at', t
    );
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Security: RLS on, no policies, no public-role privileges.
-- Only the backend (service_role key, which bypasses RLS) can read or write.
-- Customer data (users, carts, orders, payments) must never be reachable with
-- the anon key that ships inside the mini app.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'products', 'product_variants', 'product_images', 'users',
    'cart_items', 'orders', 'order_items', 'payments'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('revoke all on sequence public.%I from anon, authenticated', t || '_id_seq');
  end loop;
end $$;
