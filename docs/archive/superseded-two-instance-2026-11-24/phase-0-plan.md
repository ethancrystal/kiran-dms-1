# Phase 0 plan: Foundations (2026-11-24)

One of four phase plans: [Phase 1](2026-11-24-phase-1-closure-plan.md), [Phase 2](../will-be-implemented/2026-11-24-phase-2-plan.md), [Phase 3](../will-be-implemented/2026-11-24-phase-3-plan.md). Source of the phase definition: `docs/11-roadmap.md`. Status is stated only by the board in `docs/ACTIVITY.md` section 12; this file quotes it. Not committed, not on the board, no log entry yet.

## Goal

Decisions settled, data understood, skeleton running. **Exit (Gate 0, signed only by MJ):** owner and manager can log in with MFA to an empty office app; the Excel import dry-run shows clean data; decisions are logged; ACTIVITY enforcement is active in CI.

Board today: **Gate 0 NOT PASSED.**

## State of each work item

| ID | Work item | Board status | What the check shows |
|---|---|---|---|
| P0-01 | Resolve the Phase 0 decisions | NOT STARTED | D-08 confirmed (B-01). Still pending from this list: B-03 (OQ-03, who is the owner account), B-04 (OQ-04), B-05 (OQ-06/07), B-06 (OQ-08), B-07 (OQ-10), B-08 (OQ-11). B-02 and B-09 have interim dummy answers |
| P0-02 | Excel load and dry-run import | IN PROGRESS | Tool done; the real file has not been delivered (B-02), so the real-file run is MJ's (gate-0 checklist action 7) |
| P0-03 | Karachi territories, pilot territory and pilot rep | NOT STARTED | Interim dummy territory and rep under B-09; the real ones are MJ's |
| P0-04 | Repo, CI, Supabase, Next.js skeleton | IN PROGRESS | Built in practice: repo, CI with seven jobs and the app exist. The row looks not updated |
| P0-05 | Owner and manager auth with TOTP | IN PROGRESS | `/office/mfa` exists and `proxy.ts` refuses a non-AAL2 session on every `/office` path. Creating the real owner is MJ's (ACTIVITY section 10) |
| P0-06 | RLS test harness in CI | IN PROGRESS | Reopened for B-26; B-26 finding 7 still waits on B-15 (a) |
| P0-07 | Vendor sign-ups (WhatsApp, SMS, maps) | NOT STARTED | Human-only. B-08 (OQ-11) and H-21 (map provider) are pending |
| P0-08 | Configuration definitions | VERIFIED (L-0030) | Defaults are `[default-unconfirmed]` (A-01, B-05) |
| P0-09 | Enforce the protocol | DONE (self-reported) | Preflight, log check and SessionStart hook exist |
| P0-10 | Gate 0 sign-off by MJ | NOT STARTED | |

## Plan

Ordered so that everything an agent can do is done before MJ is asked to sign.

1. **Agent: make the board true.** Update P0-01, P0-04, P0-05 and P0-06 with what is built and its evidence, or reopen what is missing. Quote the evidence per row in the log entry.
2. **Agent: the open rows of the gate-0 checklist.** Work `docs/gate-0-checklist.md` line by line: tick each item that the repository proves, and list every item that is MJ's with the exact action. No item is ticked on a summary.
3. **Agent: real-file import, prepared.** `packages/import` writes nothing to any database. P1-02 part d (SAL-10, the real import) was never built and has no plan. Write that plan (dry-run, office approval, opening balances as "opening invoice" rows, idempotent replay), for MJ to approve before it is built.
4. **Agent: B-26 finding 7 and B-15 (a).** Ask MJ for the `KIRAN_SENSITIVE_TERMS` secret, then make the owner-term scan fail on an empty list in CI.
5. **Agent: B-53 (b) to (d) and B-47, as a checklist for MJ.** Hosted Site URL and redirect URLs, the auth settings of `docs/runbooks/owner-bootstrap.md` steps 2 to 4, the confirm-email choice, the owner account with TOTP, and the real company details.
6. **MJ: the decisions.** B-03, B-04, B-05, B-06, B-07, B-08. Until answered the defaults in section 14 of `docs/ACTIVITY.md` apply and stay marked `[default-unconfirmed]`.
7. **MJ: the human actions.** Vendors (P0-07), the real Excel file (B-02), the real territories and pilot rep (B-09), the owner account.
8. **MJ: sign Gate 0.** Recorded in the section 8 table of `docs/ACTIVITY.md` and logged.

## Blockers this phase waits on

B-02, B-03, B-04, B-05, B-06, B-07, B-08, B-09, B-15 (a), B-26 (finding 7), B-47, B-53 (b) to (d).

## Note on order

Phase 1 work has run ahead of Gate 0 under MJ's instruction. That is recorded, not judged here. The effect is that items 1 to 5 above can run at any time, and item 8 waits only on MJ.