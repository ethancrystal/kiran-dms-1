# 2026-11-25 06:00 PKT · Grok · grok-4.7 · feat/office-deposits-writeoffs · TASK

**Task:** P1-07 (bank deposits and receivable write-offs; PAY and CTL money screens). Shop badge wording on the public catalogue.

**What / why:** The execution map named four server functions with no office caller. Order closure already has a caller on main. This slice adds the two money screens and leaves the catalogue upload on its existing per-row path, because the bulk function does not record opening stock and the upload page does.

Bank deposits: /office/deposits calls office_record_bank_deposit and reads the list back with office_bank_deposits. The office cash figure on Cash handover now says bank deposits reduce it, which is what the ledger write already does. Receivable write-offs: /office/writeoffs calls owner_writeoff_receivable and office_writeoffs, after office_salon_open_installments. The function still requires the owner and records the write-off in one step. A manager is refused by the database. Maker is not separate from checker in that function, so the page does not pretend there is a second approval. The public shop badge for a product with no stock now says Not available, the same words as the salon portal.

Read before editing: docs/ACTIVITY.md sections 0 to 5, 12 and 14; the five newest entries for this area were 2026-11-24-phase-1-completion-report, 2026-11-24-execution-map-reconciliation, 2026-11-23-gemini-port, 2026-11-22-mj-integration-plan-decision and 2026-11-20-writeoff-approval-and-branch-cleanup. pnpm agent:preflight exited 0 on this branch.

**Evidence:** branch feat/office-deposits-writeoffs, from origin/main. The ten local commits on feat/p1-closure were left there. The untracked phase plans and workflows folder were not committed.

```
pnpm -C apps/web test
4 files, 39 tests passed
pnpm -C apps/web exec tsc --noEmit
exit 0
pnpm typecheck
exit 0
pnpm activity:check
OK
pnpm exec biome check --write on the ten touched web files
exit 0, two pre-existing img warnings on the shop pages
```

Not run: pnpm db:test, the Playwright suites, and a browser pass of the two new screens. No migration, policy or grant changed. node_modules was reinstalled from the lockfile because pdfkit was missing; the lockfile was not changed.

The coverage checker refused the first push because the two new pages were not cited in docs/coverage/matrix.yaml. CTL-04 now cites the deposit page and is IN PROGRESS. PAY-07 cites the write-off page. Slip photos, the two-day deposit alert, and a second person on the write-off are still absent.

The office browser job then failed on two tests that already fail on main (run 45479247532). The device approval sentence is shown twice, inline and in the notice, so a page-wide text lookup is ambiguous. Those assertions now read the inline device-notice. The salon portal poll reloaded on every pass and aborted its own retry; it now reloads the no-account state once.

**Next / needs:** An independent check of the two screens on a real stack, including a manager refused by the write-off function and a deposit larger than office cash. Bulk catalogue import is still the per-row upload. The write-off function does not yet match the 2026-11-20 ruling that an owner or a manager may decide, with maker not equal to checker. Do not widen the function in the page.

Security checklist:
[x] RLS enabled and forced; no new table, so no new policy (H-13)
[x] Append-only respected; the pages only call the existing functions (H-06, H-07)
[x] Mutations go through the existing security definer functions, with a client id (H-08)
[x] Audit triggers already on the tables; this slice adds none (H-17)
[x] No vault, supplier or cost data (H-01, H-05)
[x] No secrets or real personal data in the diff (H-02, H-03, H-20)
[x] The write-off function stays owner-only; the page does not grant the manager (H-15, H-16)
[x] The board row P1-07 names the screens; the route inventory lists them (H-25)
[x] The unit tests that ran are recorded above; database and browser tests were not run (H-23, H-24)
