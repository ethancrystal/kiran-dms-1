# 2026-12-12 19:40 PKT · Hermes · Solar Mini 4.5 · branch-consolidation · TASK
**Task:** Bring all open branches of the app/system into the canonical repo (laviezah/kiran-dms) so future changes build on one base, and leave the tree buildable.

**What / why:** Four remote branches still carried commits not on VERIFICATION: `feat/impl-pass-2026-11-26` (workflow scripts), `feat/p2-rep-onboarding-gate2-readiness` (gate-2 metrics engine + WhatsApp receipts/message-log RPCs and types), `feat/staging-env-readiness` (surface-aware Supabase env resolver + deploy docs) and `fix/roles-coverage-salon-refusal` (derived/evidence docs, log preservation, workflow scripts, test lint/cleanup). Also merged the empty initial commit on `laviezah/main` (79aac22) so the canonical remote's main is an ancestor of this branch and a fast-forward push is possible. All four now report 0 unique commits against VERIFICATION.

**Conflicts resolved:** `packages/shared/src/rpc-contract.ts` and `packages/shared/src/types.ts` (HEAD vs p2 branch). Resolution keeps HEAD's types and adds the branch's Gate 2/WhatsApp additions: `Gate2EvaluationResult`, `Gate2CriteriaMap` (+5 criteria types), `GateSignoffRow`, `AcknowledgeDigestResult`, `OwnerSignoffGate2Result`, `DigestReviewRow`, `MessageChannel`/`MessageType`/`MessageStatus`, `OutboundMessageRow`, `PaymentReceiptMessageResult`, `InstallmentReminderItem`, `DispatchRemindersResult`, `ReorderNudgeItem`, `DispatchNudgesResult`, `UserCnicResult`, plus `SalonCatalogueItem.is_low_stock`. The rpc-contract keeps both RPC sections (order review/disputes/shortfalls/dispatch/audit seals/credit groups + WhatsApp/Gate 2) with a unioned import list. `docs/ACTIVITY.md` keeps HEAD's B-63…B-66 blocker rows and drops the branch's duplicate B-64 baseline row. `.env.example` takes the branch (split-surface overrides match the new `resolveSupabaseEnv`).

**Type/lint repairs introduced by the merge (not behaviour changes):**
- `apps/web/components/request-lines.tsx` — `repProductOptions` now types the RPC as the real `RepAvailabilityRow` (the SQL returns `available_units`/`is_low_stock`, no line/kit/step/unit), fixes a stale `RepCatalogueAvailabilityItem` cast and the unused-import path; `salon/page.tsx` passes full `PickOption` fields to `LinePicker`; `demand/page.tsx` gains the `catalogue_attempt` label for the new `DemandSource` member.
- `packages/shared/src/index.ts` re-exports `./catalogue-search` so `searchCatalogue` is importable.
- `packages/shared/src/types.ts` adds the shared `RepAvailabilityRow` used by that RPC and the client.
- Biome formatting/import-sorting applied to the touched shared files.

**Evidence:**
- `pnpm typecheck` → exit 0 (packages/shared, packages/import, apps/web all "Done").
- `pnpm lint` (biome check, 426 files) → exit 0, no errors.
- Merges: 3a77f2a (p2 gate2/whatsapp), 5e2d891 (staging env), 09cd4ab (roles-coverage/logs), 8581ce3 (laviezah/main initial commit), on top of 2b4c3ee and f62f3ac.
- Branch check: `git log VERIFICATION..origin/<each>` = 0 commits for all four.

**Not run:** `pnpm db:test` (no local Supabase/Postgres stack available in this environment), Playwright E2E (no browser stack). No hosted apply. Nothing pushed — no commit or push was made to any remote; MJ reviews the diff and commits/pushes.

**Self-verification:** Builder verifies its own work on this branch, per L-0401.
**Next / needs:** MJ to review the merge commits and diff, then push `VERIFICATION` → `laviezah/kiran-dms` main (fast-forward possible after the 79aac22 merge). Then run `pnpm db:test` and the gate2/whatsapp suites against a live local stack to close the verification gap.
Security checklist:
[x] No schema or RLS change in this consolidation (merges only, plus type/UI compile fixes)
[x] No secrets, supplier data or real personal data in the diff (H-01, H-02, H-03, H-20)
[x] No governance or permission change (H-15, H-16)
[x] No destructive or production action (H-19)
[x] Docs/log record exact changes and evidence (H-25)
[x] No weakening of a security control; the two test-only edits on the roles-coverage branch are style/optional-chaining, no assertion removed