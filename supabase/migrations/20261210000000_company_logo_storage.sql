-- B-46: the company logo asset (owner decision, 2026-12-10).
--
-- The invoice PDF already reads company.profile.logo_url / logo_path (lib/invoice-pdf.ts) and the
-- documents type carries both. This migration adds the one thing the UI was missing: a private-to-
-- the-owner storage bucket for the logo, with the 350 KB limit the decision sets.
--
-- The bucket is public because a company logo is public branding: it appears on every invoice the
-- salon sends out. Writes are owner-only through app.user_role(), so an authenticated rep or a
-- manager cannot replace the mark even though they can read it. The profile write itself still
-- goes through app.owner_set_config, which is owner-only at AAL2 and keeps the reason in the audit.

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('company-assets', 'company-assets', true, 360000, array['image/png', 'image/jpeg'])
    on conflict (id) do update
      set public = true,
          file_size_limit = 360000,
          allowed_mime_types = array['image/png', 'image/jpeg'];

    drop policy if exists company_assets_owner_write on storage.objects;
    create policy company_assets_owner_write on storage.objects
      for all to authenticated
      using (bucket_id = 'company-assets' and app.user_role() = 'owner')
      with check (bucket_id = 'company-assets' and app.user_role() = 'owner');

    drop policy if exists company_assets_read on storage.objects;
    create policy company_assets_read on storage.objects
      for select to anon, authenticated
      using (bucket_id = 'company-assets');
  end if;
end $$;