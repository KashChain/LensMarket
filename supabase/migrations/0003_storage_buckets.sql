-- LensMarket storage buckets and policies
--
-- Both buckets are private (public = false). The Next.js server uploads and
-- streams objects with the service role after authorizing the request. The
-- policies below allow an authenticated user to manage objects only inside
-- their own folder if a future client-side upload path is added.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'product-images',
    'product-images',
    false,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'verification-documents',
    'verification-documents',
    false,
    10485760,
    array['application/pdf', 'image/jpeg', 'image/png']
  )
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Product images: <user_id>/<uuid>.<ext>
drop policy if exists "users upload product images to their own folder" on storage.objects;
create policy "users upload product images to their own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "users read product images in their own folder" on storage.objects;
create policy "users read product images in their own folder"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "users update product images in their own folder" on storage.objects;
create policy "users update product images in their own folder"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "users delete product images in their own folder" on storage.objects;
create policy "users delete product images in their own folder"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Verification documents: verifications/<user_id>/<uuid>.<ext>
drop policy if exists "users upload their own verification documents" on storage.objects;
create policy "users upload their own verification documents"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'verification-documents'
    and (storage.foldername(name))[1] = 'verifications'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

drop policy if exists "users read their own verification documents" on storage.objects;
create policy "users read their own verification documents"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'verification-documents'
    and (storage.foldername(name))[1] = 'verifications'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

drop policy if exists "users update their own verification documents" on storage.objects;
create policy "users update their own verification documents"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'verification-documents'
    and (storage.foldername(name))[1] = 'verifications'
    and (storage.foldername(name))[2] = auth.uid()::text
  )
  with check (
    bucket_id = 'verification-documents'
    and (storage.foldername(name))[1] = 'verifications'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

drop policy if exists "users delete their own verification documents" on storage.objects;
create policy "users delete their own verification documents"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'verification-documents'
    and (storage.foldername(name))[1] = 'verifications'
    and (storage.foldername(name))[2] = auth.uid()::text
  );
