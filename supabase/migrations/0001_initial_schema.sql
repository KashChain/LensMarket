-- LensMarket production schema (Supabase / PostgreSQL)
-- Mirrors src/lib/types.ts so the Supabase driver behaves like the local driver.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Shared helper: keep updated_at fresh on every UPDATE.
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Users and credentials
-- users.id matches auth.users.id. Supabase Auth owns passwords in production;
-- the credentials table exists for parity with the local driver and is locked
-- down so only the service role can read it.
-- ---------------------------------------------------------------------------
create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  role text not null check (role in ('photographer', 'camera_shop', 'admin')),
  full_name text not null,
  phone text,
  status text not null default 'active' check (status in ('active', 'suspended')),
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.credentials (
  user_id uuid primary key references public.users(id) on delete cascade,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table public.individual_profiles (
  user_id uuid primary key references public.users(id) on delete cascade,
  display_name text not null,
  bio text,
  location text,
  avatar_url text,
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'verified', 'rejected')),
  verified_at timestamptz,
  verified_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.business_profiles (
  user_id uuid primary key references public.users(id) on delete cascade,
  business_name text not null,
  slug text not null unique,
  description text,
  registration_number text,
  kra_pin text,
  physical_address text,
  location text,
  phone text,
  email text,
  logo_url text,
  verification_status text not null default 'pending'
    check (verification_status in ('pending', 'verified', 'rejected')),
  verification_notes text,
  verified_at timestamptz,
  verified_by uuid references public.users(id) on delete set null,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.business_verifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business_profiles(user_id) on delete cascade,
  document_type text not null,
  document_name text not null,
  file_ref text not null,
  uploaded_at timestamptz not null default now(),
  reviewed_by uuid references public.users(id) on delete set null,
  reviewed_at timestamptz,
  notes text
);

-- ---------------------------------------------------------------------------
-- Marketplace
-- ---------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  icon text not null default 'camera',
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  seller_id uuid not null references public.users(id),
  category_id uuid not null references public.categories(id),
  equipment_id text not null unique,
  title text not null,
  description text not null,
  brand text not null,
  model text not null,
  price_kes numeric(14, 2) not null check (price_kes >= 0),
  condition text not null
    check (condition in ('brand_new', 'like_new', 'excellent', 'good', 'fair')),
  location text not null,
  stock integer not null default 0 check (stock >= 0),
  availability_status text not null default 'in_stock'
    check (availability_status in ('in_stock', 'out_of_stock', 'removed')),
  views_count integer not null default 0 check (views_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  url text not null,
  storage_path text,
  alt_text text not null default '',
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Orders and payments
-- ---------------------------------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  buyer_id uuid not null references public.users(id),
  seller_id uuid not null references public.users(id),
  status text not null default 'pending_payment'
    check (status in (
      'pending_payment', 'paid', 'processing', 'ready_for_collection',
      'shipped', 'delivered', 'completed', 'cancelled', 'disputed'
    )),
  payment_method text not null check (payment_method in ('mpesa', 'ckb')),
  payment_status text not null default 'pending'
    check (payment_status in ('pending', 'successful', 'failed', 'cancelled', 'refunded')),
  payment_environment text not null default 'production'
    check (payment_environment in ('production', 'simulation')),
  subtotal_kes numeric(14, 2) not null check (subtotal_kes >= 0),
  total_kes numeric(14, 2) not null check (total_kes >= 0),
  delivery_method text not null check (delivery_method in ('pickup', 'delivery')),
  delivery_address text,
  buyer_phone text not null,
  buyer_note text,
  verification_code text not null unique,
  is_demo boolean not null default false,
  paid_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  dispute_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id),
  title_snapshot text not null,
  image_url_snapshot text,
  condition_snapshot text not null
    check (condition_snapshot in ('brand_new', 'like_new', 'excellent', 'good', 'fair')),
  equipment_id text not null,
  unit_price_kes numeric(14, 2) not null check (unit_price_kes >= 0),
  quantity integer not null check (quantity > 0),
  line_total_kes numeric(14, 2) not null check (line_total_kes >= 0),
  created_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  method text not null check (method in ('mpesa', 'ckb')),
  amount_kes numeric(14, 2) not null check (amount_kes >= 0),
  amount_ckb text,
  status text not null default 'pending'
    check (status in ('pending', 'successful', 'failed', 'cancelled', 'refunded')),
  environment text not null default 'production'
    check (environment in ('production', 'simulation')),
  provider_ref text,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create table public.mpesa_transactions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  payment_id uuid not null references public.payments(id) on delete cascade,
  merchant_request_id text,
  checkout_request_id text not null unique,
  phone_number text not null,
  amount_kes numeric(14, 2) not null check (amount_kes >= 0),
  account_reference text not null,
  transaction_desc text not null,
  status text not null default 'pending'
    check (status in ('pending', 'successful', 'failed', 'cancelled')),
  result_code integer,
  result_desc text,
  mpesa_receipt_number text,
  environment text not null default 'production'
    check (environment in ('production', 'simulation')),
  callback_payload jsonb,
  reconciled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.ckb_transactions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  payment_id uuid not null references public.payments(id) on delete cascade,
  tx_hash text,
  from_address text,
  to_address text not null,
  expected_amount_ckb text not null,
  expected_amount_shannon text not null,
  network text not null check (network in ('testnet', 'mainnet')),
  status text not null default 'pending'
    check (status in ('pending', 'submitted', 'confirmed', 'failed', 'simulated')),
  confirmations integer not null default 0 check (confirmations >= 0),
  block_number text,
  environment text not null default 'production'
    check (environment in ('production', 'simulation')),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- CKB trust layer, reputation, receipts
-- ---------------------------------------------------------------------------
create table public.equipment_records (
  id uuid primary key default gen_random_uuid(),
  equipment_id text not null unique,
  product_id uuid not null unique references public.products(id) on delete cascade,
  model text not null,
  category_id uuid not null references public.categories(id),
  seller_id uuid not null references public.users(id),
  current_owner_id uuid not null references public.users(id),
  condition text not null
    check (condition in ('brand_new', 'like_new', 'excellent', 'good', 'fair')),
  record_hash text not null,
  record_payload jsonb not null,
  anchor_status text not null default 'unanchored'
    check (anchor_status in ('unanchored', 'submitted', 'confirmed', 'failed', 'simulated')),
  anchor_tx_hash text,
  anchored_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.ownership_events (
  id uuid primary key default gen_random_uuid(),
  equipment_record_id uuid not null references public.equipment_records(id) on delete cascade,
  equipment_id text not null,
  event_type text not null check (event_type in ('listed', 'transferred')),
  from_user_id uuid references public.users(id) on delete set null,
  to_user_id uuid references public.users(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  event_hash text not null,
  payload jsonb not null,
  anchor_status text not null default 'unanchored'
    check (anchor_status in ('unanchored', 'submitted', 'confirmed', 'failed', 'simulated')),
  anchor_tx_hash text,
  anchored_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.seller_reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id),
  buyer_id uuid not null references public.users(id),
  seller_id uuid not null references public.users(id),
  rating integer not null check (rating between 1 and 5),
  title text,
  comment text not null,
  verified_purchase boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.seller_reputation (
  seller_id uuid primary key references public.users(id) on delete cascade,
  rating_avg numeric(3, 2) not null default 0 check (rating_avg >= 0 and rating_avg <= 5),
  rating_count integer not null default 0 check (rating_count >= 0),
  verified_reviews integer not null default 0 check (verified_reviews >= 0),
  completed_orders integer not null default 0 check (completed_orders >= 0),
  disputes_count integer not null default 0 check (disputes_count >= 0),
  updated_at timestamptz not null default now()
);

create table public.wallet_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  address text not null,
  network text not null check (network in ('testnet', 'mainnet')),
  did text not null,
  chain text not null default 'ckb' check (chain = 'ckb'),
  sign_type text,
  proof_identity text,
  proof_signature text,
  message_hash text,
  proof_type text not null default 'ckb-signature'
    check (proof_type in ('ckb-signature', 'seed-demo', 'simulated')),
  is_primary boolean not null default false,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, address, network)
);

create table public.wallet_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  nonce text not null,
  message text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.transaction_receipts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  receipt_number text not null unique,
  verification_code text not null unique,
  payload jsonb not null,
  receipt_hash text not null,
  anchor_status text not null default 'unanchored'
    check (anchor_status in ('unanchored', 'submitted', 'confirmed', 'failed', 'simulated')),
  anchor_tx_hash text,
  anchored_at timestamptz,
  environment text not null default 'production'
    check (environment in ('production', 'simulation')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Reports, notifications, audit, contact messages
-- ---------------------------------------------------------------------------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.users(id) on delete set null,
  target_type text not null check (target_type in ('listing', 'user', 'order')),
  target_product_id uuid references public.products(id) on delete set null,
  target_user_id uuid references public.users(id) on delete set null,
  target_order_id uuid references public.orders(id) on delete set null,
  reason text not null,
  details text,
  status text not null default 'open'
    check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  resolution_note text,
  reviewed_by uuid references public.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb,
  created_at timestamptz not null default now()
);

create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  subject text not null,
  message text not null,
  status text not null default 'new' check (status in ('new', 'read')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index users_role_idx on public.users (role);
create index users_status_idx on public.users (status);

create index business_verifications_business_id_idx on public.business_verifications (business_id);

create index categories_display_order_idx on public.categories (display_order);

create index products_seller_id_idx on public.products (seller_id);
create index products_category_id_idx on public.products (category_id);
create index products_availability_idx on public.products (availability_status);
create index products_created_at_idx on public.products (created_at desc);

create index product_images_product_id_idx on public.product_images (product_id, display_order);

create index orders_buyer_id_idx on public.orders (buyer_id);
create index orders_seller_id_idx on public.orders (seller_id);
create index orders_status_idx on public.orders (status);
create index orders_created_at_idx on public.orders (created_at desc);

create index order_items_order_id_idx on public.order_items (order_id);
create index order_items_product_id_idx on public.order_items (product_id);

create index payments_order_id_idx on public.payments (order_id);
create index payments_status_idx on public.payments (status);
-- Only one successful payment may settle an order.
create unique index payments_one_successful_per_order_idx
  on public.payments (order_id)
  where status = 'successful';

create index mpesa_transactions_order_id_idx on public.mpesa_transactions (order_id);
create index mpesa_transactions_payment_id_idx on public.mpesa_transactions (payment_id);
create unique index mpesa_transactions_receipt_number_idx
  on public.mpesa_transactions (mpesa_receipt_number)
  where mpesa_receipt_number is not null;

create index ckb_transactions_order_id_idx on public.ckb_transactions (order_id);
create index ckb_transactions_payment_id_idx on public.ckb_transactions (payment_id);
-- A CKB transaction hash can only be recorded once.
create unique index ckb_transactions_tx_hash_idx
  on public.ckb_transactions (tx_hash)
  where tx_hash is not null;

create index equipment_records_seller_id_idx on public.equipment_records (seller_id);
create index equipment_records_current_owner_id_idx on public.equipment_records (current_owner_id);

create index ownership_events_record_id_idx on public.ownership_events (equipment_record_id);
create index ownership_events_order_id_idx on public.ownership_events (order_id);

create index seller_reviews_seller_id_idx on public.seller_reviews (seller_id);
create index seller_reviews_product_id_idx on public.seller_reviews (product_id);
create index seller_reviews_buyer_id_idx on public.seller_reviews (buyer_id);

create index wallet_connections_user_id_idx on public.wallet_connections (user_id);
create index wallet_challenges_user_id_idx on public.wallet_challenges (user_id);

create index transaction_receipts_order_id_idx on public.transaction_receipts (order_id);
create index transaction_receipts_verification_code_idx on public.transaction_receipts (verification_code);

create index reports_status_idx on public.reports (status);
create index reports_reporter_id_idx on public.reports (reporter_id);
create index reports_target_product_id_idx on public.reports (target_product_id);
create index reports_target_user_id_idx on public.reports (target_user_id);
create index reports_target_order_id_idx on public.reports (target_order_id);

create index notifications_user_id_idx on public.notifications (user_id, is_read, created_at desc);

create index audit_logs_actor_id_idx on public.audit_logs (actor_id);
create index audit_logs_created_at_idx on public.audit_logs (created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create trigger users_set_updated_at before update on public.users
  for each row execute function public.set_updated_at();
create trigger individual_profiles_set_updated_at before update on public.individual_profiles
  for each row execute function public.set_updated_at();
create trigger business_profiles_set_updated_at before update on public.business_profiles
  for each row execute function public.set_updated_at();
create trigger products_set_updated_at before update on public.products
  for each row execute function public.set_updated_at();
create trigger orders_set_updated_at before update on public.orders
  for each row execute function public.set_updated_at();
create trigger payments_set_updated_at before update on public.payments
  for each row execute function public.set_updated_at();
create trigger mpesa_transactions_set_updated_at before update on public.mpesa_transactions
  for each row execute function public.set_updated_at();
create trigger ckb_transactions_set_updated_at before update on public.ckb_transactions
  for each row execute function public.set_updated_at();
create trigger equipment_records_set_updated_at before update on public.equipment_records
  for each row execute function public.set_updated_at();
create trigger seller_reviews_set_updated_at before update on public.seller_reviews
  for each row execute function public.set_updated_at();
create trigger seller_reputation_set_updated_at before update on public.seller_reputation
  for each row execute function public.set_updated_at();
create trigger wallet_connections_set_updated_at before update on public.wallet_connections
  for each row execute function public.set_updated_at();
create trigger reports_set_updated_at before update on public.reports
  for each row execute function public.set_updated_at();
