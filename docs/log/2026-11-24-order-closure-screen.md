# 2026-11-24 21:55 PKT · AutoClaw Agent · nemotron-3-ultra · feat/office-close-order · TASK

**Task:** Phase 1 closure plan Step 2d — give `app.office_close_order` a real UI caller on the office order page (B-45), with a database guard test.

**What / why:** the function existed in migration `20261122020000` but no file under `apps/web` referenced it, so a delivered, fully paid order could not be closed from the product. The plan lists this as one of four "IMPLEMENTED — NOT VERIFIED" screens with no caller.

**Evidence:**

- `apps/web/app/office/(shell)/orders/[id]/page.tsx`: a `Close order` action appears only for `delivered` orders. It calls `office_close_order` with a per-attempt `client_id` kept in a ref until the database answers, so a lost reply replays the same key instead of creating a second closure (H-08). The reason is optional; the database supplies "Delivered and settled" when it is blank. Refusals stay inside `ConfirmAction` in the database's own words, and the order is reloaded on success.
- `supabase/tests/operational-completion.test.ts`: new test proves office-only execution (rep refused with 42501), missing client_id, too-short reason and unknown order (all 22023). The full delivered+paid happy path with replay is not covered here: it needs an invoiced order fixture; recorded as owed, not claimed.
- Checks run for real:

```
pnpm typecheck                                                     exit 0
pnpm lint                                                          exit 0 (46 warnings / 39 infos)
pnpm -C apps/web test                                              30 passed
pnpm exec vitest run --config supabase/tests/vitest.config.ts operational-completion.test.ts
   -> Test Files 1 passed; Tests 7 passed
pnpm agent:preflight                                               PREFLIGHT OK
```

**Security checklist:**
- [x] RLS/policies unchanged (H-13) — existing SECURITY DEFINER function called as-is
- [x] Append-only respected (H-06, H-07) — order_closure rows are not edited from the UI
- [x] Mutations via SECURITY DEFINER fn (H-08) — the sole write is office_close_order with a stable idempotency key
- [x] Audit trigger/hash chain untouched (H-17) — the function sets its own purpose
- [x] No vault/supplier/cost data in the diff (H-01, H-05)
- [x] No secrets or real personal data in the diff (H-02, H-03, H-20)
- [x] Governance powers unchanged (H-15) — office role and AAL2 still decided by the database and shell
- [x] No control weakened or skipped (H-16) — reason, status and unpaid-invoice checks stay in the database
- [x] Docs match code; deviations logged (H-25)
- [x] Evidence recorded from real commands (H-23, H-24)

**Next / needs:** a real-stack browser journey for closing a delivered order, and the remaining no-caller screens (bulk import, bank deposits, write-offs) from the same plan step.
