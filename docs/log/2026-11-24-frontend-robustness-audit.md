# 2026-11-24 04:20 PKT · AutoClaw Agent · nemotron-3-ultra · feat/frontend-robustness-audit · TASK

**Task:** Frontend robustness/usability audit of all three surfaces (office, rep PWA, salon portal), with a prioritised plan before any code change. Requested by MJ in chat, 2026-11-24.

**What / why:** MJ: “the frontend of the dashboard is not good at all we need to make it more robust and user friendly”, then chose all three surfaces, all four concern areas (visual, robustness, usability, audit-first) and a new branch from `origin/main` that leaves the staged two-instance work untouched. This entry is the audit; it changes no product code.

**Where:** linked worktree `/home/kiran-dms-ui-audit`, branch `feat/frontend-robustness-audit`, head `b3e59a2`. The main checkout `/home/kiran-dms-deploy` and its staged changes were left alone.

**Evidence:**
- Surfaces: `app/office` 32 pages / ~10,746 lines, `app/app` 18 / 2,239, `app/salon` 4 / 1,063; `globals.css` 217 lines.
- Route boundaries: no `loading.tsx`, `error.tsx`, `global-error.tsx` or `not-found.tsx` anywhere.
- Hand-rolled loading text 33 occurrences; shared `ListState` used unevenly (imported in 30 files); `aria-live` 0 and `role="status"` 0 while `role="alert"` appears 112 times.
- `ConfirmAction` unmounts its trigger and renders a form in place; `autoFocus` 0, `onKeyDown` 0, Escape 0 — focus and keyboard dismissal are missing.
- Client rendering: 34 `"use client"` files, ~10,971 office lines; pages fetch on mount; only 2 `router.refresh`/`reload()` calls app-wide.
- Mobile: `globals.css` stacks tables below 40rem and hides `thead` with no `data-label`; `.office-nav a` padding gives ~26 px targets; rep home is a list of plain text links.
- Metadata/titles: 2 of 59 page files set a title.
- Sign-in: rep login has no resend-code path; no countdown or live-region feedback.
- Good patterns kept: `ConfirmAction`, `ListState`, `useRpcRead`, `db()/rows()/rpc()`, central money/date/status helpers, dark mode, invoice print, outbox on `/app`.

The full finding table (F1–F14) and the phased plan (A correctness/a11y, B workflow feedback, C visual pass, D performance) with acceptance criteria are in `docs/audit/2026-11-24/frontend-ux-audit.md`.

**Deliberately not done:** no UI code changed; no commits; no push; nothing merged into the staged two-instance branch.

**Phase A implementation (same day, same branch, no product behaviour change):**

- Route boundaries: `app/global-error.tsx`, plus `loading.tsx`, `error.tsx`, `not-found.tsx` at the root, `/app`, `/office` and `/salon` (13 files), all built on the new `components/page-state.tsx`.
- One shared async state: `PageState` / `Loading` / `ErrorNote` / `EmptyNote`; `ListState` now uses the polite live region; 29 pages and components replaced their hand-rolled muted loading paragraph with the shared Loading component. Live-region count went from 0 to every loading/error path.
- `ConfirmAction`: API unchanged, but the trigger stays mounted, the reason field takes focus when opened, Escape closes and restores focus, and the input is tied to its error with `aria-describedby`.
- Touch targets: office nav links and summaries, list/action buttons, inline-form controls and link cards are at least 44 px tall.
- Tables on phones: wide tables scroll sideways inside their card instead of stacking values with no headings; the devices tables opt into labelled stacking (`data-table` + `data-label`), so each stacked row names its field.
- Rep Today: the plain text-link list became a task grid of cards with a primary “Start your day” action.
- Titles: `lib/page-titles.ts` plus `PageTitle` in the office shell, rep shell, salon layout and office login/MFA layouts; root metadata gained a title template. Every route now names its page.
- Test added: `apps/web/e2e/ux-basics.spec.ts` (titles on the three sign-in surfaces, unknown-route 404 card).

**Checks run for real:**

```
pnpm typecheck                exit 0
pnpm lint                     exit 0 (46 warnings, 39 infos — the recorded baseline)
pnpm -C apps/web test         24 passed
NEXT_PUBLIC_* placeholder     pnpm -C apps/web build exit 0
pnpm -C apps/web test:e2e     120 passed
```

Not run: `pnpm db:test` (no database change in this phase), `test:e2e:stack` (needs Docker). Focus/Escape is verified by code review and the existing unit/build checks; a browser-level focus assertion still belongs to the stack suite.

**Security checklist:**
- [x] RLS/policies unchanged (H-13) — docs and audit only
- [x] Append-only respected (H-06, H-07)
- [x] No mutation path touched (H-08)
- [x] Audit trigger/hash chain untouched (H-17)
- [x] No vault/supplier/cost data in the diff (H-01, H-05)
- [x] No secrets or real personal data in the diff (H-02, H-03, H-20)
- [x] Governance powers unchanged (H-15)
- [x] No control weakened or skipped (H-16) — the audit recommends adding controls, not removing them
- [x] Docs match code; deviations logged (H-25) — findings cite real files and counts
- [x] Evidence recorded from real commands/reads (H-23, H-24)

**Next / needs:** Phase A is implemented and verified on this branch. MJ reviews the diff, then chooses Phase B (notices, resend-code, error summary, refresh) or a page-by-page visual pass (Phase C).


**Phase B implementation (same day, same branch):**

- Notice channel: `components/notice.tsx` `NoticeProvider` in the root layout plus an inline `Notice`. 31 mutation screens moved off the inline output element; devices, salon sign-up/application and the invitation flow use `notify()` so a redirect cannot lose the result.
- Resend: `lib/use-code-resend.ts`, used by rep login, salon login, sign-up and invitation. 30-second cooldown, error reset, `shouldCreateUser` unchanged (false on the two sign-ins), inbox/spam guidance on every code step.
- Error summary: `components/form-error-summary.tsx` and pure `lib/form-validation.ts` on New Order, salon request and salon application; field links, first-field focus, `aria-describedby`, database wording kept verbatim.
- Refresh: `router.refresh()` on the auth/sign-up redirects and after a salon write; `docs/audit/2026-11-24/phase-b-refresh-policy.md` records why the other lists are client-owned.
- Tests: `lib/form-validation.test.ts` (6), `apps/web/e2e/phase-b-workflows.spec.ts` (3 journeys).

**Checks run for real (Phase B):**

```
pnpm typecheck                exit 0
pnpm lint                     exit 0 (46 warnings, 39 infos — recorded baseline)
pnpm -C apps/web test         30 passed
pnpm -C apps/web test:e2e     123 passed (120 baseline + 3 new)
```

Not run: `pnpm db:test` (no database change), `test:e2e:stack` (needs Docker). The three DB-backed mutation journeys in the Phase B acceptance criteria cannot run in this harness: it uses placeholder Supabase settings, and `proxy.ts` gates the signed-in surfaces. They are covered by the pure validation tests and code review; the stack suite remains the place for a browser-level approval/order/request assertion.

**Next / needs:** MJ reviews the Phase B diff, then chooses Phase C (visual pass) or a merge of A+B.
