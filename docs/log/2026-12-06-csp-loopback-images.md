# 2026-12-06 02:36 PKT · Developer · Auto · fix/e2e-office-product-picture · TASK
**Task:** — (office browser tests job red on e2e-stack/office.spec.ts:991, P1-19 product picture; areas touched: apps/web/next.config.ts)
**What / why:** The full CSP added on 2026-11-29 (a22efb3) allowed images only from self, data, blob and https. The local Supabase stack serves signed picture URLs over http://127.0.0.1:54321, so the browser refused the uploaded picture and its naturalWidth stayed 0. The 2026-12-02 change (ed16adc) added loopback http to connect-src only. This adds the same two loopback sources to img-src. Hosted Supabase is https, so production behaviour is unchanged; nothing else in the policy moves.
**Evidence:** Base origin/main 8cf02b5. CI on main and on e73d924 fail office.spec.ts:991 at the naturalWidth poll (line 1021) since 2026-12-03. Probe: next start, then a 1x1 PNG from a second loopback http server loaded in the page: main build gave naturalWidth 0, this branch gave 1. curl -I /office/login shows the new img-src. pnpm -C apps/web build OK; pnpm typecheck OK; pnpm lint OK; CI=1 playwright test 131 passed, 2 failed, the same two as main (owner-manager.spec.ts:921, fixed in pull request 182, and the flaky ux-basics.spec.ts:7 title check). Not run here: e2e-stack (no Docker on this machine); CI runs it on this pull request.
**Next / needs:** Code Reviewer and Optimizer review; confirm office.spec.ts:991 goes green in CI. roles-coverage.spec.ts:510 is the next, separate pull request. No merge without MJ naming this pull request.

Security checklist (tick honestly):
[x] RLS enabled+forced; policies + role×table tests added/updated (H-13) (n/a)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) (n/a)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) (n/a)
[x] Audit trigger present; hash chain verifies (H-17) (unchanged)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) (n/a)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15) (unchanged)
[x] No control weakened, skipped or "temporarily" disabled (H-16) (img-src gains loopback http only, matching connect-src; framing lock and other directives unchanged)
[x] Docs match code; deviations logged (H-25)
[x] Tests actually run; real results recorded (H-23, H-24)
