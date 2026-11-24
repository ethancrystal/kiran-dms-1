import { redirect } from "next/navigation";

// MJ 2026-11-20 (docs/log/2026-11-20-mj-rep-scope-stock-investors.md, ruling 1): the rep does not
// deliver the order. P1-47 (alignment slice C3) retires the Deliver page behind a redirect to Today;
// the read-only orders list on /app/orders stays. The office's delivery-approval path is unchanged.
export default function RetiredDeliver() {
  redirect("/app");
}
