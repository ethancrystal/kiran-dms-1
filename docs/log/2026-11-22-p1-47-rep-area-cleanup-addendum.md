# 2026-11-22 19:30 PKT · AutoClaw (MJ's session agent) · AutoClaw runtime · chore/finish-2026-11-22 · CORRECTION

**Task:** — (restore the continuation that belongs to the merged entry 2026-11-22-fe-rep-area-cleanup; documentation only)

**Corrects:** 2026-11-22-fe-rep-area-cleanup (the entry's Evidence record is missing its continuation, which was written by the orchestrating session but never committed to the branch).

**What happened.** The continuation was appended with a relative path while the process working directory was the shared primary checkout, so the text landed as an untracked stray file there instead of in the rep-area-cleanup branch's entry; the gap was found during the worktree finish-out. The slice's fixes themselves were committed and merged through pull request 143 (commits ba43a5f and fe7fadd); only this record was missing. It is restored verbatim below.

**Continuation 2026-11-22 17:10 PKT (orchestrating session, same branch)**

**What / why:** The first CI runs on the pushed head failed the office browser job with two journey failures, both found and fixed here. This continuation is recorded on the branch before the rerun, per H-23: the failures are real and are named, not waved away.

**Failure 1 (deterministic, this slice's own defect):** journey J1 (apps/web/e2e-stack/office.spec.ts, the rep sign-in and check-in/out journey) still asserted the rep salon page's Account card (heading Account, balance testid, Nothing is owed) at line 336, but slice C3 removed the money section from that page per MJ's 2026-11-20 ruling 1 (the MoneySection import and element are gone; the read-only MyCollections list stays). The fix-pass journeys were re-pointed but this block was missed, and the suite had never run in CI before the pull request existed, so the miss surfaced only now. Fixed by asserting the removal itself: the Account heading, the balance testid and Nothing is owed each have count 0, the Record payment button stays count 0, and the read-only heading Payments you recorded here is visible. The assertion is stronger than before, not weaker: the page must prove the money section is gone and the read-only list is present.

**Failure 2 (flaky race, two runs lost it):** the discount-tiers journey's last step signs into the salon portal and asserts the ready state (roles-coverage.spec.ts, the /Waiting for the office|Send request|order/i text). The login page replaces its URL with /salon once the code verifies, and the account RPCs load async; a first paint racing the session cookie lands the terminal no-active-account state, which the page has no recovery of its own. CI run 44935095247 lost this race once before (the existing comment records it) and runs 45017823065 and 45020066925 lost it again; main's own runs passed, so the branch's failures are timing, not its content. Fixed with a bounded reload: while the salon-account-state testid is visible the journey reloads, and the same assertion then must hold within 30 seconds. The assertion is unchanged; only the landing race is absorbed.

**Evidence:** CI runs 45017823065 (head 4ab4276) and 45020066925 (head dd59936): office browser job failure, 2 failed - office.spec.ts J1 at line 336 (getByRole heading Account, element not found) and roles-coverage.spec.ts discount tiers at line 410 (the same text regex, element not found); migrations, RLS matrix, lint, typecheck, secret scan, dependency advisories and the rep PWA suite all pass on both heads. The two fixes are uncommitted at the time of this continuation and the rerun on the pushed head must show the office browser job green before the pull request merges.

**Not run:** the e2e-stack suite locally (no Docker on this host); the fix is verified by the CI rerun only, as before.

**Outcome now known:** the rerun did show it - ci run 45026897217 and agent-compliance run 45026897172 green on head fe7fadd, all nine required checks, and the merge landed through pull request 143.
