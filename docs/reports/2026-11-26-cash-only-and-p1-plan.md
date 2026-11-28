# Cash-only alignment, P1-08 and P1-09 — reconciliation and implementation plan

**Basis:** `origin/main` at `75ec0f1`, read in the isolated worktree `C:\Users\moizjmj\K-worktrees\audit-2026-11-26`.
**Status:** proposal only. No code, migration, requirement, coverage row or security rule was changed. Nothing was committed or pushed.
**Author:** AutoClaw, on MJ's cash-only instruction of 2026-11-26.

The instruction is authoritative: the business is cash-only, it will not store real bank-account information, and it will not process bank transfers, cards or gateways. That decision removes bank plumbing. It does not remove cash accounting, receivables, approvals, custody, reconciliation or audit.

---

## 1. What the decision does and does not change

**It does change:**
- No company bank details are collected, printed, or stored for the launch.
- The bank-transfer branch of a payment is not an operational path.
- Bank statement import and matching (PAY-06, Phase 2) is not built.
- Bank-detail re-authentication and bank-change notification (CTL-16) have nothing to protect.

**It does not change**, and no work below may weaken:
- AAL2/MFA on office actions — `app.assert_actor_ready()` already refuses an office role without AAL2 (`supabase/migrations/20261024223304_foundation.sql:233`).
- Owner/manager authorization and the governance split (D-08).
- Maker ≠ checker, enforced by the database (`approval_maker_ne_checker`, `:115`).
- Append-only financial tables and the audit hash chain.
- Idempotency by `client_id` on every money mutation.
- Cash custody, rep bag reconciliation, handover settlement.

---

## 2. Traceable reconciliation

| Requirement or feature | Existing implementation (code evidence) | Cash-only relevance | Recommended treatment |
|---|---|---|---|
| Company bank account configuration | `company.bank_accounts` config key seeded in `supabase/migrations/20261101100000_invoice_document.sql:32`; edited at `apps/web/app/office/(shell)/settings/page.tsx` through `app.owner_set_config` | No real bank details are needed | Stop printing on documents; keep the key empty; retirement needs MJ's decision (D-CASH-1) |
| Bank details on invoices and receipts | `apps/web/lib/invoice-pdf.ts:554`, `apps/web/components/invoice-sheet.tsx:229` render `bank_accounts` | Not needed | Omit the section when the list is empty (it already is conditional; the default seed must become empty) |
| Bank-detail re-authentication | CTL-16 requires MFA re-auth and an owner notification; as built only owner + AAL2 + reason (`owner_set_config`), no fresh re-auth, no notification | No bank details to change | Do not build; mark not applicable through the same decision |
| Bank-change notification | Same row; no implementation exists | No bank changes | Do not build |
| Bank transfer as a payment method | `public.pay_method` = `('cash','bank_transfer')` (`20261103154528_payments.sql:35`); cash rows must carry no bank name or reference (`:76`) | Not an operational path | No new payment may use it; keep the enum value so history stays readable; needs MJ's decision (D-CASH-1) |
| Bank deposit recording | `public.bank_deposit` + `app.office_record_bank_deposit` + `app.office_bank_deposits` (`20261122020000_operational_completion.sql:640`) | Cash physically leaves the office, but the bank's identity is not needed | Keep the custody movement; drop bank identity and statement matching (D-CASH-2) |
| Bank statement reconciliation | PAY-06, Phase 2, not built | Out of scope for a cash-only launch | Retire from Phase 1 planning; no decision needed to leave it unbuilt |
| Cash collection (rep at salon) | `app.rep_record_payment` (`20261103154528_payments.sql:592`) through internal `app.record_payment` (`:284`) | Essential | Preserve; make it reachable offline through the outbox (P1-09) |
| Office cash collection | `app.office_record_cash` (`20261103210000_office_cash.sql`) into the office pool | Essential | Preserve and test |
| Cash handover and reconciliation | `public.handover`, `handover_response`, disputed settlement (P1-30), `owner_offboard_readiness` counts pending handovers | Essential | Preserve; make it an offboarding precondition (§4.2) |
| Receipt generation | Receipt written inside `app.record_payment` (`20261103154528_payments.sql:384`); office and rep views; the salon sees receipt numbers only (`apps/web/app/salon/page.tsx:738`); no salon receipt document, no sending | Essential | Complete the salon-visible receipt document; keep the receipt tied to an accepted cash row, never to a printed page |
| Customer balances and receivables | `app.installment_state`, ageing screen (P1-07), `public.receivable_writeoff` | Essential | Preserve; write-offs must pass an approval (§4.1) |
| Receivable write-off approval | `app.owner_writeoff_receivable` posts immediately, owner-only, idempotent, no checker (`20261122020000_operational_completion.sql:255`). `approval_kind` already contains `'write_off'` (`20261024223304_foundation.sql:42`) but nothing uses it | Essential | Build the maker-checker lifecycle on the existing approval framework (§4.1) |
| Intraday cash cap | CTL-17, refused above cap until a handover; the requirement text also mentions "or bank deposit" | Essential; the handover path is enough | Keep the handover release; the deposit variant follows D-CASH-2 |
| Balance confirmation (CTL-11) | Coverage row: `none found`, NOT STARTED (`docs/coverage/matrix.yaml:1104`) | Essential control for receivables | Build (§4.3) |
| Owner exception digest (CTL-15) | Coverage row: sources exist (`audit_event`, `approval_request`, `credit_event`, `stock_count`), no implementation (`matrix.yaml:1116`) | Essential oversight | Build in-app first (§4.4) |

---

## 3. Decisions only MJ can make

These retire or amend fixed requirements, so they are left unresolved and written as exact proposals.

**D-CASH-1 — retire bank plumbing from the Phase 1 scope.**
"The Kiran launch is cash-only. Company bank details are not collected, stored, printed or changed. CTL-16 (bank-detail re-authentication and owner notification) and the bank-transfer method of PAY-02 are retired for Phase 1; PAY-06 (bank statement reconciliation) stays out of Phase 1. `pay_method.bank_transfer` remains in the schema only so historical rows stay readable, and no new payment may use it. `company.bank_accounts` stays empty and no document prints it."

**D-CASH-2 — cash deposits out of the office.**
"Cash leaving the office is a custody event, not a banking integration. It records the date, the amount, who counted it, and an optional slip photo. No bank name, branch, account number or statement matching is stored or required. CTL-04's bank-matching half is retired; its cash-custody half stays."

**D-CASH-3 — nothing else in the money controls is retired.**
"Cash receipts, allocations, receivables, write-off approvals, handovers, disputes and audit trails remain in force exactly as specified."

Until MJ answers, agents must not edit `docs/03`, `docs/16`, the coverage matrix or `docs/06` to mark these done.

---

## 4. Implementation plan, in dependency order

Each step is a vertical slice: migration → RPC → screen → database tests → browser test. No step starts before the one above it is verified on a real database.

### 4.1 Write-off approval lifecycle (money integrity first)

**Current state.** `app.owner_writeoff_receivable` (`20261122020000_operational_completion.sql:255`) requires the owner, validates the remaining balance, locks the client id, and inserts the write-off in one call. There is no request, no checker, and no pending state. The framework already provides everything else: `approval_kind` includes `'write_off'` (`foundation.sql:42`), `app.request_approval` (`:639`), and `app.decide_approval` (`:671`) refuses the maker and requires AAL2 through `assert_office`.

**Change.**
1. `app.office_request_writeoff(p_client_id, p_installment_id, p_amount_paisa, p_reason)` — owner or manager; validates the balance; writes a `control.approval_request` of kind `write_off` with `subject_type='installment'`, `subject_id`, `checker_role_required='manager'` (the owner or a manager may decide), and the amount in `payload`. It changes no balance.
2. `app.office_post_writeoff(p_request_id, p_client_id)` — refuses an unapproved or cancelled request, refuses a maker posting their own approval, rechecks the remaining balance at use, then inserts `receivable_writeoff` with `approved_by = checker_id` and the request id recorded.
3. `app.owner_writeoff_receivable` stops being callable by application roles; the office screen calls the two functions above. Existing tests that assert the one-step owner path are rewritten to the new lifecycle — that is a behaviour change MJ ordered, not a loosened assertion, and the reason is recorded in the log entry.
4. `apps/web/app/office/(shell)/writeoffs/page.tsx` shows request → pending → decide, with the reason and the checker.

**Acceptance.** A pending request leaves the balance untouched; the maker cannot approve it; a manager's request can be approved by the owner and vice versa; a rejected or cancelled request never posts; a replay posts once; every row is audited; AAL2 is required at request and at decision.

### 4.2 Offboarding enforcement (custody before access removal)

**Current state.** `owner_offboard_readiness` computes cash, bag units, pending handovers, territories, devices and open days (`:991`). `owner_complete_offboard` (`:1067`) enforces only pending handovers, then revokes devices, ends territories and closes days. `app.owner_set_status` can set `offboarded` without any of that, and the Team screen calls only `owner_set_status` (`apps/web/app/office/(shell)/team/page.tsx:142`).

**Change.**
1. `owner_complete_offboard` refuses unless cash balance is zero, bag units are zero, no rep day is open, no territory assignment is open, and no handover is pending or disputed — each with its own message naming the leftover.
2. `owner_set_status` refuses `offboarded` outright; offboarding has one door.
3. The Team screen shows the readiness result and disables the action, but the database is the boundary.

**Acceptance.** Each precondition has a negative test; a rep with Rs 1 cash or one bag unit cannot be offboarded; `owner_set_status('offboarded')` is refused; the final event is audited and the device and vault access are revoked.

### 4.3 Balance confirmation (CTL-11)

**Change.** New append-only tables `balance_confirmation` and `balance_discrepancy_case`; a weekly selection function that picks a random sample of salons per rep for the week (server-side, recorded, not client-chosen); an office RPC to record the DMS figure at the moment of the call, the figure the salon stated, who called and when, and agreement or discrepancy; a case opened automatically on a mismatch. The screen must not present a copied DMS figure as the salon's confirmation.

**Acceptance.** The DMS figure is snapshotted at confirmation time; a staff-copied figure is not accepted as independent; a mismatch opens exactly one case; corrections are append-only.

### 4.4 Owner exception digest (CTL-15)

**Change.** One office page and one RPC that count, from real event sources only: cash discrepancies, stock variances, pending approvals, write-offs, unusual adjustments, failed syncs, handover issues and material account changes. Each block names its source table and its window. A block with no source stays visibly empty rather than showing a fabricated zero.

**Acceptance.** Each source is exercised by a test that creates one event and sees it counted; a source that is not wired is shown as unavailable, not as zero; nothing is sent over WhatsApp in this step.

### 4.5 Offline representative writes (P1-09)

**Current state.** The outbox is complete and tested (`apps/web/lib/outbox/index.ts`): `submit` (`:197`) writes to the encrypted store first, reuses the `client_id`, drains in order, keeps dependencies, and never drops a refusal. `startSync` (`:255`) has no caller. The rep screens call `rpc()` directly (`apps/web/app/app/rep-day.tsx:170,330`; `salons/[id]` `:258,314,376`; `apps/web/components/money-section.tsx:49`), so with no signal the action fails and nothing is stored.

**Change.**
1. Mount `startSync()` once in the rep layout.
2. Route every offline-eligible write through `submit()`: check-in, check-out, count, visit, note, create salon, order card, cash collection, demand. The allowed set is already the `OutboxFn` union in `lib/outbox/types.ts`; retired actions (`rep_submit_delivery`, `rep_attach_signature`, rep delivery per MJ's 2026-11-20 ruling) are removed from that union rather than left as dead paths.
3. A cash collection captured offline is labelled pending and gets no official receipt number until the server accepts it; the screen says so.
4. Refusals stay visible with the database's words.

**Acceptance (browser, not Node-only).** Offline → record visit, note, order card and cash collection → each appears in `/app/outbox` → reload keeps them → reconnect syncs each exactly once → a refused item shows its reason → sign-out wipes only that login.

**Explicitly not queued.** Anything whose authorization, stock or credit decision must be made at the server (approvals, deliveries, anything depending on live stock) stays online-only with a clear message.

---

## 5. Test strategy and gates

| Layer | What proves it |
|---|---|
| Database | New tests beside the existing suites: maker-checker, AAL2 refusal, replay, balance recheck at use, offboarding preconditions, confirmation snapshot |
| RLS | Every new table gets RLS enabled and forced in the same migration and its rows in the role × table matrix |
| Browser | The offline journey above on the real UI, plus the office approval and offboarding screens |
| Real stack | Blocked on this host (§ baseline report); CI's migrations and office browser jobs are the independent check |

No step is `VERIFIED` until its tests have run and their real output is in the log entry.

---

## 6. Out of scope, deliberately

- Bank-account management, bank re-authentication, bank notifications, payment gateways, cards, online payments.
- Storefront work, Shopify, agent features.
- WhatsApp delivery of the digest; the in-app digest comes first.
- Any change to `docs/16-project-completion-goal.md`, requirement IDs, coverage definitions or security rules before MJ answers D-CASH-1 to D-CASH-3.

---

## 7. Risks

1. **Retiring bank requirements by editing docs first** would make a requirement look complete without a decision. The plan leaves them unresolved until MJ answers.
2. **Offline cash** can create a receipt-shaped object that is not a receipt. The plan requires a visible pending state and withholds the official number until the server accepts.
3. **Offboarding** is the easiest control to bypass through `owner_set_status`; the plan closes that door in the database, not the page.
4. **Balance confirmations** can degrade into staff copying the DMS figure; the plan records both figures separately and treats a copy as no confirmation.
