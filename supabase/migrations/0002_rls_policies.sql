-- LensMarket Row Level Security
--
-- The Next.js server uses the Supabase service-role key, which bypasses RLS
-- after authorizing the actor in application code. These policies are a
-- second layer of defence for the public anon/authenticated keys:
--   * public marketplace data is read-only;
--   * private data is limited to its owner or is service-role only;
--   * no client role can insert, update or delete rows directly.

alter table public.users enable row level security;
alter table public.credentials enable row level security;
alter table public.individual_profiles enable row level security;
alter table public.business_profiles enable row level security;
alter table public.business_verifications enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.mpesa_transactions enable row level security;
alter table public.ckb_transactions enable row level security;
alter table public.equipment_records enable row level security;
alter table public.ownership_events enable row level security;
alter table public.seller_reviews enable row level security;
alter table public.seller_reputation enable row level security;
alter table public.wallet_connections enable row level security;
alter table public.wallet_challenges enable row level security;
alter table public.transaction_receipts enable row level security;
alter table public.reports enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.contact_messages enable row level security;

-- Credentials and internal logs are never reachable with anon/authenticated keys.
revoke all on table public.credentials from anon, authenticated;
revoke all on table public.audit_logs from anon, authenticated;
revoke all on table public.contact_messages from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Public marketplace reads
-- ---------------------------------------------------------------------------
create policy "categories are publicly readable when active"
  on public.categories for select
  to anon, authenticated
  using (is_active = true);

create policy "visible products are publicly readable"
  on public.products for select
  to anon, authenticated
  using (availability_status <> 'removed');

create policy "images of visible products are publicly readable"
  on public.product_images for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_images.product_id
        and p.availability_status <> 'removed'
    )
  );

create policy "photographer profiles are publicly readable"
  on public.individual_profiles for select
  to anon, authenticated
  using (true);

create policy "seller reputation is publicly readable"
  on public.seller_reputation for select
  to anon, authenticated
  using (true);

create policy "seller reviews are publicly readable"
  on public.seller_reviews for select
  to anon, authenticated
  using (true);

create policy "equipment records are publicly readable"
  on public.equipment_records for select
  to anon, authenticated
  using (true);

create policy "ownership events are publicly readable"
  on public.ownership_events for select
  to anon, authenticated
  using (true);

-- ---------------------------------------------------------------------------
-- Owner-only reads
-- ---------------------------------------------------------------------------
create policy "users can read their own account"
  on public.users for select
  to authenticated
  using (id = auth.uid());

-- business_profiles contains KRA PIN and registration details, so only the
-- owning shop can read it directly. Public seller pages use the server-side
-- service role and expose only public columns.
create policy "shops can read their own business profile"
  on public.business_profiles for select
  to authenticated
  using (user_id = auth.uid());

create policy "shops can read their own verification documents"
  on public.business_verifications for select
  to authenticated
  using (business_id = auth.uid());

create policy "buyers and sellers can read their own orders"
  on public.orders for select
  to authenticated
  using (buyer_id = auth.uid() or seller_id = auth.uid());

create policy "order items are visible to the order participants"
  on public.order_items for select
  to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_items.order_id
        and (o.buyer_id = auth.uid() or o.seller_id = auth.uid())
    )
  );

create policy "payments are visible to the order participants"
  on public.payments for select
  to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = payments.order_id
        and (o.buyer_id = auth.uid() or o.seller_id = auth.uid())
    )
  );

create policy "m-pesa transactions are visible to the order participants"
  on public.mpesa_transactions for select
  to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = mpesa_transactions.order_id
        and (o.buyer_id = auth.uid() or o.seller_id = auth.uid())
    )
  );

create policy "ckb transactions are visible to the order participants"
  on public.ckb_transactions for select
  to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = ckb_transactions.order_id
        and (o.buyer_id = auth.uid() or o.seller_id = auth.uid())
    )
  );

create policy "receipts are visible to the order participants"
  on public.transaction_receipts for select
  to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = transaction_receipts.order_id
        and (o.buyer_id = auth.uid() or o.seller_id = auth.uid())
    )
  );

create policy "users can read their own wallets"
  on public.wallet_connections for select
  to authenticated
  using (user_id = auth.uid());

create policy "users can read their own wallet challenges"
  on public.wallet_challenges for select
  to authenticated
  using (user_id = auth.uid());

create policy "reporters can read their own reports"
  on public.reports for select
  to authenticated
  using (reporter_id = auth.uid());

create policy "users can read their own notifications"
  on public.notifications for select
  to authenticated
  using (user_id = auth.uid());
