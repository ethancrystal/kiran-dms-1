# Frontend robustness and usability audit — all three surfaces

Date: 2026-11-24 · Branch: `feat/frontend-robustness-audit` (from `origin/main` `b3e59a2`) · Author: AutoClaw Agent (Hermes)
Surfaces: office `/office` (32 pages), rep PWA `/app` (18 pages), salon portal `/salon` (4 pages).

Status: Phases A and B implemented on this branch on 2026-11-24 (evidence in docs/log/2026-11-24-frontend-robustness-audit.md); Phases C–D remain. The counts below describe the pre-change tree.

This is an audit and plan only. No product code was changed. Every count below was produced by reading or grepping the tree at the commit above.

## Method

- Static review of the shells, representative pages (`office/(shell)/page.tsx`, `devices`, `orders`, `order-form`, `app/page.tsx`, `app/login/page.tsx`, `salon/page.tsx`, `salon/login`, `salon/signup`), shared components (`confirm-action`, `use-rpc-read`, `rpc`) and `globals.css`.
- Counts across `apps/web/app`, `apps/web/components`, `apps/web/lib`.
- Existing checks were not re-run for this audit; the branch carries no code change. Unit/e2e baseline for this commit is in the branch history and CI.

## Findings

| # | Finding | Evidence | Impact | Severity |
|---|---|---|---|---|
| F1 | No route-level loading or error boundaries anywhere. | `find app -name loading.tsx -o -error.tsx -o -global-error.tsx -o -not-found.tsx` → none | A thrown render or a stuck promise shows Next's default/blank state; recovery differs per page | High |
| F2 | Loading and empty states are hand-rolled and inconsistent. | 33 occurrences of literal `Loading…`; `ListState` (a shared loading/error/empty primitive) is imported in 30 files but many pages bypass it | Some pages flicker, others hang with no cue; empty lists give no next step | High |
| F3 | No live regions. | `aria-live` = 0, `role="status"` = 0 across `app`/`components`; `role="alert"` = 112 | Screen readers do not hear async results, validation errors or refreshed lists | High (a11y) |
| F4 | Focus is lost when an action opens an inline form; keyboard dismissal absent. | `ConfirmAction` unmounts its trigger button and renders a `<form>` in place; `autoFocus` = 0, `onKeyDown` = 0, no Escape handling anywhere | Keyboard and TalkBack users land on `<body>` mid-flow; no way to cancel with Escape | High (a11y) |
| F5 | Office is almost entirely client-rendered. | 34 `"use client"` files, ~10,971 lines under `app/office`; pages fetch on mount | Larger JS, no streaming/skeletons, repeated reads on every navigation; harder to keep NFR-02 (rep shell < 300 KB gzip) as UI grows | Medium |
| F6 | Mobile tables lose their column meaning. | `globals.css` `@media (max-width: 40rem)` turns `table/thead/tbody/tr/th/td` into blocks and hides `thead`; no `data-label` pattern exists | On a phone, a devices/orders/stock row is a stack of values with no field names | High |
| F7 | Touch targets are below 44 px in primary navigation and list links. | `.office-nav a` padding `0.3rem 0.5rem` (~26 px tall); rep home renders plain `<p><a href…>` text links; only route/day controls get min-height 44 px | Mis-taps on the low-end Android profile the rep PWA targets | Medium |
| F8 | Success feedback is inconsistent. | 15 client redirects after writes; no toast/notification module (`toast`=0, `notify`=0). Devices uses `<output className="ok">`; other pages rely on redirect or a local string | After saving, the user cannot tell whether it worked on several screens | Medium |
| F9 | Stale data after mutations or other sessions. | Only 2 `router.refresh`/`reload()` calls in the whole web app; most pages reload local state after their own action only | A change made by another user (or the same user in another tab) stays invisible until manual reload | Medium |
| F10 | Browser tab gives no page context. | Only 2 of 59 page files export metadata/set a title | Every tab reads “Kiran DMS”; with several office pages open the tabs are indistinguishable | Low |
| F11 | Design system is thin and uneven. | One 217-line `globals.css`; 8 different breakpoints (62/56/40/34 rem …); ad-hoc classes (`inline-form`, `row spread`, `tiles`, `summary`, `card` used differently per page); no icon set, no type/spacing scale beyond `h1`/`h2` | The surface looks plain and inconsistent; density varies between pages | Medium (perceived quality) |
| F12 | Sign-in flows lack recovery affordances. | Rep login has “Use a different email” but no “Resend code”; neither login shows which inbox to check, rate-limit guidance, or a countdown; errors are generic | A delayed email becomes a dead end | Medium |
| F13 | Offline behaviour exists only on `/app`. | Outbox/sync bar under `lib/outbox`; office and salon have no offline banner or retry | A dropped connection mid-write on office/salon shows a raw refusal with no retry | Medium |
| F14 | Error copy is the database message verbatim. | `lib/rpc.ts messageOf()` returns `error.message` as-is; pages render it in `role="alert"` | Usually good (the DB words are deliberate); occasionally verbose/technical for a non-technical user | Low |

## What is already good (do not rewrite)

- Money formatting, dates and status words are centralised (`lib/money.ts`, `lib/time.ts`, `lib/overview.ts`).
- `ConfirmAction`, `ListState`, `useRpcRead`, `db()/rows()/rpc()` are sound primitives; devices/salons/orders use them well.
- Dark mode, print/invoice styles, RLS-aware reads, device gate and outbox are working patterns.
- No native `alert()`/`window.confirm()`; destructive actions ask for a reason inline.

## Prioritised plan

### Phase A — correctness and accessibility (do first; low visual risk)

1. Add `app/loading.tsx`, `app/error.tsx`, `app/global-error.tsx`, `app/not-found.tsx`; give office/app/salon shells equivalent boundaries.
2. Replace ad-hoc loading/error/empty markup with `ListState`/shared `<PageState>`; add `role="status"` for loading and `aria-live="polite"` for notices.
3. Fix `ConfirmAction`: keep a stable trigger, focus the first field when opened, close on Escape, restore focus on cancel, mark the form `aria-label`, associate errors with `aria-describedby`.
4. Mobile tables: add a `data-label` mechanism (CSS `::before` from a `data-label` attribute, or a card layout) so stacked rows keep their headings.
5. Touch targets: raise nav/list link and inline-button hit areas to ≥44 px; audit the rep home link list into a card/grid.
6. Metadata: add a `title` per route (server `metadata` or a small client hook), including page context in the topbar.

Acceptance: unit tests for the new primitives; Playwright checks for focus return, Escape cancel, a stacked-table row showing its label at 360 px, and no console errors on each boundary.

### Phase B — workflow feedback

7. One shared notice/toast component (polite live region) for saves, refusals and background refreshes; use it instead of silent redirects.
8. Resend-code flow on rep and salon login (new `signInWithOtp` call, cooldown, clear error reset).
9. Form error summary: focus the first invalid field, link the summary to fields, keep the database wording.
10. Refresh strategy: explicit reload after each mutation (already the pattern on devices) plus `router.refresh()` where a server component owns the list; document which pages need it.

Acceptance: e2e journeys for approve-device, create-order, salon request, rep login, salon login, each asserting the visible result and a reload.

### Phase C — visual design pass

11. Define a small token set (spacing scale, type scale, radii, shadows) in `globals.css`; keep CSS-first, no UI library, to protect the bundle budget.
12. Consistent page scaffold: header with page title/context, breadcrumb or back link, sticky primary action on long forms, section headings, card hierarchy.
13. Status/badge system for order, salon, device, approval states; icons (inline SVG) for primary nav and common actions.
14. Rep home: turn the plain link list into a task grid with clear primary action (“Start your day”).
15. Contrast and dark-mode pass; verify print (invoice/receipt) is untouched.

Acceptance: screenshot diffs at 360 px and 1280 px for one page per surface; gzip size of the rep shell still < 300 KB; keyboard walk-through of each nav group.

### Phase D — performance (only after A–C)

16. Move read-only office pages that do not need interactivity to server components; keep client islands for forms/actions.
17. Shared query cache/hooks to avoid duplicate reads on navigation.
18. Measure TTI/gzip per surface; keep the rep PWA budget in CI if it is not already.

## Suggested order of execution

A1–A6 first (one branch, small commits), then B, then C page-by-page starting with the office overview, rep home and salon portal — the three surfaces MJ sees daily. Stop after each phase for review; do not bundle a visual redesign with a behaviour fix.

## Phase B implementation (2026-11-24, same branch)

- **F8** — `components/notice.tsx` is the one polite channel. `NoticeProvider` lives in the root layout so a `notify()` before `router.replace()` is still on screen after the redirect; `persist: true` covers a full reload. Same-page writes use the inline `<Notice>` (a `role="status"` live region), replacing the 31 ad-hoc `<output className="ok">` sites. Devices, salon sign-up, salon application and the invitation flow moved to `notify()`.
- **F12** — `lib/use-code-resend.ts` gives rep sign-in, salon sign-in, salon sign-up and the invitation page one resend path: a fresh `signInWithOtp` (the sign-in pages keep `shouldCreateUser: false`), a 30-second cooldown, a cleared error and a polite announcement. Every code step says which inbox to check, including spam, and a wrong code now points to a new one.
- **F9** — `components/form-error-summary.tsx` plus the pure `lib/form-validation.ts`: New Order, salon request and salon application now show one summary, link each client mistake to the exact field, focus the first bad field and describe the field with the summary. A database refusal is shown verbatim with no invented field (`generalError`).
- **F10 / item 10** — `router.refresh()` now runs on the auth redirects and after a salon write. See `docs/audit/2026-11-24/phase-b-refresh-policy.md` for which lists are client-owned and which need a server refresh.

**Acceptance:** `apps/web/e2e/phase-b-workflows.spec.ts` covers the rep and salon login journeys (visible result, resend cooldown, error recovery). The office and salon mutation journeys need a real signed-in session and database: this e2e harness runs with placeholder Supabase settings and proxy gating, so those flows are verified by `lib/form-validation.test.ts` and code review, not by browser e2e. `test:e2e:stack` (Docker) remains the place for the browser-level approval/order/request journeys.

## Not in scope

- Backend rules, RLS, migrations (the database remains the boundary; this work changes presentation and client state only).
- New features or changed workflows (unless a finding shows the current one is unusable).
- Copy/content changes beyond error and empty-state wording needed to fix a finding.
