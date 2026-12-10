"use client";
import type { StorefrontProduct } from "@kiran/shared";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { rupees } from "@/lib/money";
import { storefrontRpc } from "@/lib/rpc";
import { storefrontImageUrl } from "@/lib/storefront-images";

export default function ShopPage() {
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [category, setCategory] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const list = await storefrontRpc<StorefrontProduct[]>("catalogue");
        setProducts(list ?? []);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const categories = [...new Map(products.map((p) => [p.category_slug, p.category_title])).entries()];
  const shown = category === "all" ? products : products.filter((p) => p.category_slug === category);

  return (
    <div className="shop-shell">
      <header className="shop-header">
        <div>
          <BrandLogo />
          <h1>Kiran Company Catalogue</h1>
          <p className="muted">Professional salon hair care products at official PKR list prices.</p>
        </div>
        <div className="row">
          <Link className="btn inline" href="/salon">
            Salon Portal
          </Link>
        </div>
      </header>

      {categories.length > 0 && (
        <nav aria-label="Product categories" className="row">
          <button type="button" className={category === "all" ? "inline" : "inline link"} onClick={() => setCategory("all")}>
            All ({products.length})
          </button>
          {categories.map(([slug, title]) => (
            <button
              key={slug}
              type="button"
              className={category === slug ? "inline" : "inline link"}
              onClick={() => setCategory(slug)}
            >
              {title}
            </button>
          ))}
        </nav>
      )}

      {loading && (
        <p className="muted" aria-busy="true">
          Loading catalogue…
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!loading && !error && shown.length === 0 && (
        <p className="muted">No published products are currently available in the catalogue.</p>
      )}

      {!loading && !error && shown.length > 0 && (
        <div className="shop-grid">
          {shown.map((p) => {
            const img = storefrontImageUrl(p.image_path);
            const priced = p.skus.map((s) => s.list_price_paisa).filter((v): v is number => typeof v === "number" && v > 0);
            const minPrice = priced.length > 0 ? Math.min(...priced) : null;
            const anyInStock = p.skus.some((s) => s.in_stock);

            return (
              <Link key={p.product_id} href={`/shop/${p.slug}`} className="shop-card">
                <div className="shop-card-img">{img ? <img src={img} alt={p.title} /> : <span>No image</span>}</div>
                <div className="shop-card-body">
                  <span className="muted">
                    {p.brand_label} · {p.category_title}
                  </span>
                  <strong>{p.title}</strong>
                  {p.summary && <span className="muted">{p.summary}</span>}
                  <div className="row spread">
                    <span className="shop-price">{minPrice !== null ? `From ${rupees(minPrice)}` : "List price on inquiry"}</span>
                    <span className={`badge ${anyInStock ? "active" : "suspended"}`}>
                      {anyInStock ? "In stock" : "Not available"}
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
