-- Allow the storefront admin emails configured in VITE_ADMIN_ALLOWLIST
-- to insert, update, and delete products and product images.

drop policy if exists "Store admin can insert products" on public.products;
create policy "Store admin can insert products"
  on public.products
  for insert
  to authenticated
  with check (
    lower(auth.jwt() ->> 'email') in (
      'rabiukehindeilesanmi@gmail.com',
      'purolampros@gmail.com'
    )
  );

drop policy if exists "Store admin can update products" on public.products;
create policy "Store admin can update products"
  on public.products
  for update
  to authenticated
  using (
    lower(auth.jwt() ->> 'email') in (
      'rabiukehindeilesanmi@gmail.com',
      'purolampros@gmail.com'
    )
  )
  with check (
    lower(auth.jwt() ->> 'email') in (
      'rabiukehindeilesanmi@gmail.com',
      'purolampros@gmail.com'
    )
  );

drop policy if exists "Store admin can delete products" on public.products;
create policy "Store admin can delete products"
  on public.products
  for delete
  to authenticated
  using (
    lower(auth.jwt() ->> 'email') in (
      'rabiukehindeilesanmi@gmail.com',
      'purolampros@gmail.com'
    )
  );

drop policy if exists "Store admin can upload product images" on storage.objects;
create policy "Store admin can upload product images"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and lower(auth.jwt() ->> 'email') in (
      'rabiukehindeilesanmi@gmail.com',
      'purolampros@gmail.com'
    )
  );

drop policy if exists "Store admin can update product images" on storage.objects;
create policy "Store admin can update product images"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'product-images'
    and lower(auth.jwt() ->> 'email') in (
      'rabiukehindeilesanmi@gmail.com',
      'purolampros@gmail.com'
    )
  )
  with check (
    bucket_id = 'product-images'
    and lower(auth.jwt() ->> 'email') in (
      'rabiukehindeilesanmi@gmail.com',
      'purolampros@gmail.com'
    )
  );

drop policy if exists "Store admin can delete product images" on storage.objects;
create policy "Store admin can delete product images"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'product-images'
    and lower(auth.jwt() ->> 'email') in (
      'rabiukehindeilesanmi@gmail.com',
      'purolampros@gmail.com'
    )
  );
