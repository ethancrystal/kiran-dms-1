# 分析师 — run 87e15de2 participant 1

**P1-08** — row says NOT STARTED; code is partial.
- Adjustment approvals/threshold: real — `request_approval('adjustment')`, `approval.stock_adjustment.owner_above` rechecked at use (mig 20261105230000:209), decided in [approvals](apps/web/app/office/(shell)/approvals/page.tsx). No gap.
- Write-off approvals: absent — [writeoffs](apps/web/app/office/(shell)/writeoffs/page.tsx) → `owner_writeoff_receivable`, one-step `assert_owner()` (mig 20261122020000:255); no caller passes `'write_off'` to `request_approval`; manager refused, contradicting doc 06 §2 (2026-11-20 "Owner and Manager both").
- Bank-detail lock: absent — Settings saves `company.bank_accounts` via `owner_set_config` (owner+AAL2+reason), no re-auth or notice (CTL-16).
- Balance confirmations: absent (CTL-11, [COVERAGE](docs/coverage/COVERAGE.md):171). Digest: absent (CTL-15:172; no table/RPC/screen).
- Offboarding: `owner_offboard_readiness`/`owner_complete_offboard` exist (mig 20261122020000:991,1067), zero callers; [Team](apps/web/app/office/(shell)/team/page.tsx) calls only `owner_set_status` (:142), skipping cash/bag/handover readiness.

**P1-09** — outbox built, unwired.
- `submit` (lib/outbox/index.ts:197) and `startSync` (:255) have no call sites; `submitWithOutbox` unused. `/app/outbox` only reads/retries → always empty.
- Rep writes call `rpc()` directly: rep-day.tsx:170,330; salons/[id]:258,314,376; money-section.tsx:49. Offline the fetch throws, error shown, nothing stored. **No rep write completes offline.**
- `e2e/outbox-*.spec.ts` Node-only, no `page.goto`; no browser test of `/app/outbox`. B-20 pending.

Dead/static: Send now/Retry/Discard wired but nothing enqueues. B-38 unrelated.