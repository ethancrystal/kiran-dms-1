import { redirect } from "next/navigation";

// MJ 2026-11-20 (docs/log/2026-11-20-mj-rep-scope-stock-investors.md, ruling 1): the rep does not
// deliver the order - delivery is done by other employees and nothing is built for them. P1-47
// (alignment slice C3) retires this page behind a redirect to Today; its dashboard link was already
// hidden (docs/log/2026-11-20-hermes-rep-order-notes.md). The office's delivery-approval path on
// /office/deliveries is unchanged.
export default function RetiredDeliveries() {
  redirect("/app");
}
