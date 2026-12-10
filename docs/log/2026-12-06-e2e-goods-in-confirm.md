# 2026-12-06 02:20 PKT · Developer · Auto · fix/e2e-goods-in-confirm · TASK
**Task:** — (restores the red rep PWA browser tests check on main; areas touched: apps/web/e2e/owner-manager.spec.ts)
**What / why:** Commit 4999731 made goods in require the checkbox "I confirm these are the actual received quantities." and updated e2e-stack/office.spec.ts, but e2e/owner-manager.spec.ts still clicked Record goods in without ticking it, so the expected notice never appeared and the low-end-android run has failed on main since 2026-12-04. The spec now first clicks without confirming and asserts the refusal message and that no receipt was sent, then ticks the checkbox and records goods in. The UI and its guard are unchanged; the test checks more than before.
**Evidence:** Base origin/main 8cf02b5. On main, playwright test failed 2 of 133 (this goods-in step, and a sign-in title check that passed on rerun with repeat-each 2, so it looks flaky); the goods-in step failed on every rerun. On this branch: pnpm -C apps/web build passed; CI=1 playwright test passed 133 of 133; biome check on the spec passed; node scripts/activity-log-check.mjs origin/main HEAD after committing. Regenerated screenshot artifacts were not committed. Not run: db:test and e2e-stack (no database or app code changed).
**Next / needs:** Code Reviewer and Optimizer review. No merge without MJ naming this pull request.

Security checklist (tick honestly):
[x] RLS enabled+forced; policies + role×table tests added/updated (H-13) (n/a: test only)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) (n/a)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) (n/a)
[x] Audit trigger present; hash chain verifies (H-17) (unchanged)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) (n/a)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15) (unchanged)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
[x] Docs match code; deviations logged (H-25)
[x] Tests actually run; real results recorded (H-23, H-24)
