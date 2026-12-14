# 2026-12-06 22:57 PKT · Copilot · Auto · branch copilot/fix-owner-approval-token-20261205 · TASK
**Task:** P1-23 browser verification and CI failure follow-up
**What / why:** Continue P1-23 verification from the merged owner approval token and exact-name-scanner branch. Reproduce the three browser failures, fix test or implementation defects only where evidence proves a defect, and rerun the smallest relevant suites.
**Evidence:**
- `pnpm agent:preflight`: exit 0, PREFLIGHT OK on `copilot/fix-owner-approval-token-20261205`.
- `pnpm typecheck`: exit 0 across Supabase tests and workspace packages.
- `pnpm lint`: exit 0, 422 files checked, 93 warnings and 6 infos.
- The three known CI failures: goods-in success at `apps/web/e2e/owner-manager.spec.ts:1039`, the product image natural width at `apps/web/e2e-stack/office.spec.ts:1021`, and the pending-device text at `apps/web/e2e-stack/roles-coverage.spec.ts:517`.
- The goods-in form requires `goodsin-confirm-quantities`; the current PWA journey does not check it before submitting.
- Not yet run locally: focused PWA and real-stack reproductions.
**Next / needs:** Reproduce, patch with evidence, rerun focused browser suites and database-adjacent checks, then add real commit and verification evidence.

Security checklist:
[n/a] RLS enabled and forced; role-by-operation policies and tests (H-13) (no table or policy change yet)
[n/a] Append-only respected; UPDATE and DELETE denied for app roles (H-06, H-07) (no table change yet)
[n/a] Mutations via SECURITY DEFINER functions, pinned search_path and idempotency (H-08) (no RPC change yet)
[n/a] Audit trigger and hash chain unchanged (H-17)
[x] No real supplier, cost, personal or secret data added (H-01, H-02, H-03, H-20)
[x] Governance powers remain owner-only and AAL2 (H-15)
[x] No control weakened or skipped (H-16)
[x] Active docs match code; no unapproved scope change (H-25)
[ ] Tests actually run; focused browser reproductions remain pending (H-23, H-24)