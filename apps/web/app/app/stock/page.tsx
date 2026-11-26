import { redirect } from "next/navigation";

// MJ 2026-11-20 (docs/log/2026-11-20-mj-rep-scope-stock-investors.md, ruling 1): the rep area has no
// bag - the office manages all stock and no product is handed to the rep. P1-47 (alignment slice C3)
// retires this page behind a redirect to Today; its dashboard link was already hidden
// (docs/log/2026-11-20-hermes-rep-order-notes.md). The office's stock-issue path on /office/stock is
// unchanged.
export default function RetiredBag() {
  redirect("/app");
}
