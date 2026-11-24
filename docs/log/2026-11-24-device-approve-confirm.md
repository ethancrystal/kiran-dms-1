# 2026-11-24 22:11 PKT · grok · Grok 4.7 · fix/device-approve-confirm · TASK

**Task:** — (office browser journey 4, SEC-03; apps/web/e2e-stack/roles-coverage.spec.ts)

**What / why:** Pull request 150 failed the office browser job on one assertion: after the owner opens Approve on the journey rep's pending phone, the notice "Approved [Test] Journey Rep's phone." never appears (run 45441566748, roles-coverage.spec.ts:512, 53 passed, 1 failed). The second click used the last Approve button on the page. Devices lists every pending phone, newest first, and ConfirmAction replaces only that row's button with the submit button of the same name. An older pending phone below the row keeps its own Approve, so last() opens that other phone and this row never submits. office.spec.ts already confirms inside the row. This change does the same. No board row: the journey already exists, and this does not change a status.

**Evidence:**
- Diagnosis: gh run view 45441566748 job 138613807629. Locator getByText('Approved [Test] Journey Rep's phone.') timed out at 5000ms, element(s) not found. The pending row itself had already been found.
- The same last() call is on origin/main at 815cbe7. Main's own office browser job on that commit (run 45307997912) is also red; this entry does not claim that run failed on this same line, because the fetched log was cut before the assertion.
- Fix: the confirm click is pendingRow.getByRole("button", { name: "Approve" }), matching office.spec.ts lines 177 to 178.
- node scripts/agent-preflight.mjs: PREFLIGHT OK on fix/device-approve-confirm.
- Not run: the office browser suite. This host has no Docker, so the real-stack Playwright job runs in CI only. pnpm db:test was not run; no migration changed.

**Next / needs:** CI on this branch. MJ's word before any merge.

Security checklist:
[x] RLS enabled and forced; policies and role x table tests (H-13) — n/a, test only
[x] Append-only respected (H-06, H-07) — n/a
[x] Mutations via SECURITY DEFINER functions (H-08) — n/a, the test still calls the existing approve path
[x] Audit trigger and hash chain (H-17) — n/a
[x] No vault, supplier or cost data (H-01, H-05) — none
[x] No secrets or real personal or supplier data (H-02, H-03, H-20) — synthetic [Test] names only
[x] Governance powers owner-only and AAL2 (H-15) — unchanged
[x] No control weakened or skipped (H-16) — the assertion stays; only the button it clicks is scoped
[x] Docs match code (H-25) — no doc change
[x] Tests actually run; real results recorded (H-23, H-24) — the failing run is quoted; the suite was not re-run here
