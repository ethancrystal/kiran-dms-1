-- =============================================================================
-- Kiran DMS · migration 20261206090000 · Clear placeholder product image paths
-- Forward-only cleanup of the ~27 synthetic image_path values inserted by
-- 20261201010000_seed_27_products_10_units.sql when no real picture bytes
-- exist in storage. Real uploads (random UUID paths) are never touched.
-- =============================================================================

do $$
begin
  perform app.set_purpose('clear seeded placeholder product image paths lacking real storage files');

  if exists (
    select 1 from information_schema.tables
    where table_schema = 'storage' and table_name = 'objects'
  ) then
    delete from storage.objects o
    where o.bucket_id = 'product-images'
      and o.name like 'products/%/%.png'
      and coalesce((o.metadata ->> 'size')::bigint, 0) = 2048
      and exists (
        select 1
        from public.product p
        where o.name = 'products/' || md5('kh-prod-27:' || p.name)::uuid::text || '/' || md5('kh-img-27:' || p.name)::uuid::text || '.png'
      );
  end if;

  update public.product p
  set image_path = null,
      updated_at = now()
  where p.image_path = 'products/' || md5('kh-prod-27:' || p.name)::uuid::text || '/' || md5('kh-img-27:' || p.name)::uuid::text || '.png';
end $$;
