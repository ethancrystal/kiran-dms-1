-- Remove only deterministic image paths created by the 20261201010000 catalogue seed.
-- Real uploads use a fresh UUID path through uploadProductImage; Storage records are not changed.
update public.product p
set image_path = null,
    updated_at = now()
where p.image_path =
  'products/' ||
  md5('kh-prod-27:' || p.name)::uuid::text ||
  '/' ||
  md5('kh-img-27:' || p.name)::uuid::text ||
  '.png';
