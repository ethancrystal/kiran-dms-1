"use client";
import type { StorefrontProduct } from "@kiran/shared";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { rupees } from "@/lib/money";
import { storefrontRpc } from "@/lib/rpc";
import { storefrontImageUrl } from "@/lib/storefront-images";

export default function ShopProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const [product, setProduct] = useState<StorefrontProduct | null | undefined>(undefined);
  const [selectedSku, setSelectedSku] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await storefrontRpc<StorefrontProduct | null>("product", { p_slug: slug });
        setProduct(res ?? null);
        if (res?.skus?.[0]) setSelectedSku(res.skus[0].sku_id);
      } catch (e) {
        setError((e as Error).message);
      }
    })();
  }, [slug]);

  const currentSku = product?.skus.find((s) => s.sku_id === selectedSku) ?? product?.skus[0] ?? null;
  const img = storefrontImageUrl(product?.image_path);

  return (
    <div className="shop-shell">
      <p>
        <Link href="/shop">← Back to catalogue</Link>
      </p>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {product === undefined && !error && (
        <p className="muted" aria-busy="true">
          Loading product…
        </p>
      )}
      {product === null && !error && (
        <div className="card">
          <h1>Product unavailable</h1>
          <p className="muted">This product is either unpublished or does not exist.</p>
        </div>
      )}

      {product && (
        <div className="card">
          <div className="doc-head">
            <div style={{ flex: "1 1 20rem", maxWidth: "28rem" }}>
              <div className="shop-card-img" style={{ borderRadius: 8, border: "1px solid var(--border)" }}>
                {img ? <img src={img} alt={product.title} /> : <span>No image</span>}
              </div>
            </div>
            <div style={{ flex: "2 1 22rem" }}>
              <p className="muted">
                {product.brand_label} · {product.category_title}
              </p>
              <h1>{product.title}</h1>
              {product.summary && <p>{product.summary}</p>}
              {product.body && <p className="muted">{product.body}</p>}

              {product.skus.length > 0 && (
                <>
                  <label htmlFor="sku-pick">Shade / Size variant</label>
                  <select id="sku-pick" value={currentSku?.sku_id ?? ""} onChange={(e) => setSelectedSku(e.target.value)}>
                    {product.skus.map((s) => (
                      <option key={s.sku_id} value={s.sku_id}>
                        {s.code} · {s.variant}
                        {s.size_value ? ` (${s.size_value} ${s.unit})` : ""}
                      </option>
                    ))}
                  </select>
                </>
              )}

              {currentSku && (
                <div style={{ marginTop: "1rem" }}>
                  <p className="shop-price" style={{ fontSize: "1.4rem", margin: "0 0 0.25rem" }}>
                    {currentSku.list_price_paisa !== null ? rupees(currentSku.list_price_paisa) : "Price on inquiry"}
                  </p>
                  <span className={`badge ${currentSku.in_stock ? "active" : "suspended"}`}>
                    {currentSku.in_stock ? "In stock" : "Not available"}
                  </span>
                </div>
              )}

              <p className="muted" style={{ marginTop: "1.5rem" }}>
                Approved salons can place direct restock requests through the <Link href="/salon">Salon Portal</Link>.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
