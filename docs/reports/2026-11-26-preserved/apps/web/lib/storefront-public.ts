import { createClient } from "@supabase/supabase-js";
import { supabaseConfigFor } from "@/lib/env";

export type StorefrontCatalogueItem = {
  category_id: string | null;
  category_slug: string | null;
  category_name: string | null;
  category_meta_title: string | null;
  category_meta_description: string | null;
  product_id: string;
  product_slug: string;
  product_name: string;
  brand_label: string | null;
  meta_title: string | null;
  meta_description: string | null;
  image_path: string | null;
  lowest_default_price_paisa: number | null;
};

export type StorefrontProductSku = {
  product_id: string;
  slug: string;
  name: string;
  brand_label: string | null;
  meta_title: string | null;
  meta_description: string | null;
  body: string | null;
  how_to_use: string | null;
  image_path: string | null;
  sku_id: string;
  code: string;
  variant: string | null;
  unit: string;
  size_value: number | null;
  default_price_paisa: number;
  available: boolean;
};

export function storefrontPublicClient() {
  const cfg = supabaseConfigFor("portal");
  if (!cfg.configured) return null;
  return createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function publicStorefrontImageUrl(path: string | null | undefined): string | null {
  const cfg = supabaseConfigFor("portal");
  if (!path || !cfg.configured) return null;
  const base = cfg.url.replace(/\/+$/, "");
  return `${base}/storage/v1/object/public/storefront-images/${path.replace(/^\/+/, "")}`;
}

export function productMonogram(name: string, brand: string | null): string {
  const source = (brand || name || "KC").trim();
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}
