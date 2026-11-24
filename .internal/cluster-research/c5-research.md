# C5 research — Offline outbox wiring (P1-09 tasks 6–9)

Read-only investigation, 2026-11-22 PKT. Repo `C:\Users\moizjmj\K`, base `origin/main` = `0dad9f7`
("Merge pull request #130 …"). C3 branch inspected as `origin/feat/rep-area-cleanup` = `96adee5`.
No branch was switched, no tracked file was modified. Everything below is either a quoted source line
or is marked as inference.

> Path note: the brief asked for `.zwork/cluster/c5-research.md`; the host refuses writes under
> `.zwork/` ("reserved for runtime state"). This file sits in the gitignored `test-results/` instead.

---

## 0. VERDICT — GO, with a re-scoped slice

**GO.** C5 can be built and verified **without** the P1-09 Task 1 server change and **without** the
"server time authoritative" DEVIATION, because C5 changes no server code at all: every item on its
deliverable list is a client-side call site (`rpc(...)` → `submit(...)`), one mount, one status
surface and one browser spec.

**But not the literal "tasks 6–9".** Three parts of that numbering are dead, stale, or a separate
slice:

| Plan task | Verdict for C5 |
|---|---|
| 6 — installable shell / service worker | Separate slice. It is a spike with an explicit no-go exit (`…p1-09…md`, Task 6 Step 1). Nothing in C5's four deliverables needs it — except one assertion, see §4.7. |
| 7 — offline read cache | Separate slice. Rewrites seven read sites (`cachedRows`) and is not named in the C5 row's deliverable list. |
| 8 — status UI + six field actions | **In C5.** |
| 9 — check-in/out, count, delivery, signature | **Half in C5**: check-in and check-out only. Delivery + signature were retired by C3 (§2.3); the count has no rep call site and the server rule behind it was removed (§2.4). |

The DEVIATION the alignment plan says C5 needs ("its server-time DEVIATION needs MJ first",
`docs/plans/will-be-implemented/2026-11-21-frontend-backend-alignment.md` §5 row C5) belongs to
Task 1, which C5 does not contain. MJ has already decided the rule Task 1 must implement (B-31(c):
1 hour). What is left is an exact-semantics question for the Task 1 slice, not a gate on the wiring.
See §3.

**What C5 therefore may not claim** (put this in the board row):
- captured-day correctness across midnight (a queued check-in captured before midnight still lands
  on the day of receipt) — needs Task 1;
- a bounded refusal for a phone clock hours/days slow — needs Task 1;
- reopening the app offline after a cold start — needs Task 6.

**Merge gate (unchanged, record it):** main's `office browser tests (Playwright, local Supabase
stack)` job has been red since the #118 merge; PR 136 fixes it and awaits MJ. A C5 PR inherits that
red check. Do not merge, do not open the PR unless MJ asks — push the branch.

---

## 1. What exists and works (plan tasks 2–5 and later additions)

### 1.1 Library, module by module

| Piece | File | Evidence it exists |
|---|---|---|
| Types, `OutboxFn`, `OutboxStore`, `SyncAttempt` | `apps/web/lib/outbox/types.ts` | `OutboxFn` at `types.ts:8-19` lists 11 functions; `SYNC_HISTORY_LIMIT = 50` at `types.ts:71` |
| Failure classification | `apps/web/lib/outbox/classify.ts` | `classifyFailure` at `classify.ts:51`; `failureMessage` at `classify.ts:62` (returns the database's own words) |
| Queue rules over an injected store | `apps/web/lib/outbox/queue.ts` | `enqueue` at `queue.ts:88`, `retry` at `queue.ts:106` |
| One serialised drain, strict head-of-line, backoff, dependencies | `apps/web/lib/outbox/drain.ts` | `drain` at `drain.ts:131`; backoff `drain.ts:30` = `min(5_000 * 2 ** attempts, 30_000)`; dependent-refusal wording `drain.ts:35` |
| AES-GCM sealing | `apps/web/lib/outbox/crypto.ts` | sealed by `store-idb.ts` on write (`store-idb.ts:143`) |
| Encrypted IndexedDB store (`kiran-outbox`, v2: `items`/`keys`/`history`) | `apps/web/lib/outbox/store-idb.ts` | `DB_VERSION = 2` at `store-idb.ts:11`; `openIdbStore` at `store-idb.ts:289`; per-login key + mark `store-idb.ts:102-107`; `clearOf` at `store-idb.ts:268` |
| Owner-scoped reads / retry / discard | `apps/web/lib/outbox/access.ts` | `holder` at `access.ts:32`, `listOwn` at `access.ts:69` |
| Sign-out: count → confirm → wipe own rows → end session → forget | `apps/web/lib/outbox/sign-out.ts` | `signOutOfPhone` at `sign-out.ts:60`; question text `sign-out.ts:95` ("will never be sent") |
| Public entry points | `apps/web/lib/outbox/index.ts` | `sync` at `index.ts:162`; **`submit` at `index.ts:197`**; `syncHistory` at `index.ts:220`; **`startSync` at `index.ts:255`** |
| "Waiting to send" page (counts, refusals with the database's words, Retry/Discard, last-50 history) | `apps/web/app/app/outbox/page.tsx` | `Waiting ({n})` at `page.tsx:99`; `Needs attention ({n})` at `page.tsx:120`; `The server refused it: {item.error}` at `page.tsx:128`; `outbox-last-sync` at `page.tsx:90` |
| Link into it | `apps/web/app/app/page.tsx` | `<a href="/app/outbox">Waiting to send</a>` at `page.tsx:137` |

### 1.2 The 8 Node-only specs (named)

All in `apps/web/e2e/`, run by `apps/web/playwright.config.ts` (`testDir: "./e2e"`); none opens a
browser page — they import `@playwright/test` only as the runner:

| Spec | `test()` blocks (static count) | What it pins |
|---|---|---|
| `outbox-classify.spec.ts` | 8 | transient / auth / rejected mapping |
| `outbox-queue.spec.ts` | 10 | seq order, idempotent enqueue, `dueItems`, `retry` |
| `outbox-drain.spec.ts` | 14 | order, refusal, backoff, auth hold, one-per-item under a lock, delivery→signature dependency |
| `outbox-crypto.spec.ts` | 8 | seal/open, wrong key, tamper, `extractable === false` |
| `outbox-history.spec.ts` | 8 | history rows per result |
| `outbox-access.spec.ts` | 12 | whose queue is shown, after sign-out, unconfirmed session |
| `outbox-gate.spec.ts` | 21 | the `/app` account gate; `/app/outbox` opens without signal |
| `outbox-signout.spec.ts` | 15 | count/confirm/wipe ordering, another login's rows untouched |
| **Total** | **96** | counted with `Select-String '^test\('`; **not** a run |

Last recorded run: `docs/log/2026-11-14-claude-p1-09-signout-wipe.md` line 18 — "**78 passed (3.5s)**,
which is the 48 existing outbox specs plus 30 new". The three specs have grown since (gate 13→21,
access 7→12, signout 10→15), so 78 + 18 = 96 today. The 2026-11-10 entry records 40 passed for the
first four specs.

**What has never been run:** `index.ts` and `store-idb.ts` have no Node spec. The 2026-11-10 log says
so explicitly ("store-idb.ts and index.ts have no test, they run only in a browser"). The store's
*read* path is exercised in a real browser by `apps/web/e2e-stack/office.spec.ts:2238` ("the rep's
Waiting to send page shows what waits…"), which **seeds sealed rows straight into IndexedDB**
(`office.spec.ts:2170-2200`, `seedOutbox`) and never sends anything. So today: the page can open a queue that the
test wrote by hand; nothing in the app writes one.

### 1.3 The gap, exactly

| Fact | Evidence |
|---|---|
| `submit()` is exported and **no page calls it** | `git grep submit(` finds only the definition (`index.ts:197`) and unrelated office code (a local `submit` at `app/office/(shell)/commission/page.tsx:99`; `f.submit(...)` on the investors page) |
| `startSync()` is exported and **never mounted** | `git grep startSync` finds only `index.ts:12` (comment) and `index.ts:255` (definition) |
| Only three app files import `lib/outbox` | `app/app/layout.tsx:5` (`heldSession`), `app/app/outbox/page.tsx:3`, `components/rep-sign-out.tsx:3` |
| No shell, no manifest, no read cache, no status component | `Test-Path` false for `apps/web/public/sw.js`, `apps/web/app/manifest.ts`, `apps/web/lib/register-sw.ts`, `apps/web/lib/cache.ts`, `apps/web/components/outbox-status.tsx` |
| Board row says the same | `docs/ACTIVITY.md:359` (P1-09): "**no page calls submit and startSync is not mounted, so rep writes are still online only**" |

---

## 2. The mutation list after C3

### 2.1 What C3 actually changed

`git diff --stat origin/main...origin/feat/rep-area-cleanup`:

```
 apps/web/app/app/deliveries/page.tsx          | 195 +----------
 apps/web/app/app/handovers/page.tsx           | 192 +----------
 apps/web/app/app/orders/[id]/deliver/page.tsx | 232 +------------
 apps/web/app/app/orders/page.tsx              |  27 +-
 apps/web/app/app/page.tsx                     |   4 +-
 apps/web/app/app/receipts/[id]/page.tsx       |   4 +-
 apps/web/app/app/salons/[id]/page.tsx         |   8 +-
 apps/web/app/app/stock/page.tsx               | 233 +------------
 apps/web/e2e-stack/office.spec.ts             | 410 ++++++--------
 docs/ACTIVITY.md                              |   1 +
 docs/log/…                                    | 138 +++++
```

The four rep pages became unconditional `redirect("/app")` server components; the rep salon page lost
`<MoneySection mode="rep">` and its `paid` reload state (`git diff … -- 'apps/web/app/app/salons/[id]/page.tsx'`:
`-import { MoneySection }` and `-<MoneySection salonId={id} mode="rep" onRecorded=…`). Ruling:
`docs/log/2026-11-20-mj-rep-scope-stock-investors.md` ruling 1, recorded in the C3 log
`docs/log/2026-11-22-fe-rep-area-cleanup.md` ("no bag, no rep delivery, no rep money handling").

### 2.2 Survivors to wire — 7 mutations, 8 call sites

Line numbers are **`origin/main`** (C5's base). C3 touches none of these call sites; the salon-page
numbers are identical on both refs (grep on each ref).

| # | `OutboxFn` | Page file | Handler (call) | Args captured at the tap |
|---|---|---|---|---|
| 1 | `rep_check_in` | `apps/web/app/app/rep-day.tsx` | `:165-177`, call at **`:169`** | `p_counted: []`, `p_lat/p_lng` from `position()` (`:166`), `p_at_client` `:173` |
| 2 | `rep_check_out` | `apps/web/app/app/rep-day.tsx` | `CloseDay` `:325-337`, call at **`:329`** | `p_at_client: new Date().toISOString()` |
| 3 | `log_visit` | `apps/web/app/app/salons/[id]/page.tsx` | `VisitForm` `:251-276`, call at **`:258`** | `p_client_id: clientId` (`:247`, `:259`), `p_arrived_at_client` `:264` |
| 4 | `add_salon_note` | same file | `NoteForm` `:309-328`, call at **`:314`** | `p_client_id` `:315`/`:305`, `p_created_at_client` `:318` |
| 5 | `rep_create_card` | same file | `CardForm` `:371-392`, call at **`:376`** | `p_client_id` `:377`/`:354` |
| 5b | `rep_create_card` | `apps/web/app/app/order-notes/page.tsx` | `:167-190`, call at **`:174`** | `p_client_id` `:175`/`:160` — **the plan's list misses this second site** |
| 6 | `create_salon` | `apps/web/app/app/salons/new/page.tsx` | `:40-65`, call at **`:45`** | `p_id: id` `:46`, `p_created_at_client` `:58`; on success `window.location.assign('/app/salons/'+id)` `:60` |
| 7 | `record_demand` | `apps/web/components/lost-demand.tsx` | `:95-125`, call at **`:106`** | `p_client_id: key` `:107`, `p_captured_at_client` `:113` |

### 2.3 Retired by C3 (3 of the plan's 10)

| `OutboxFn` | Where it lives on main | Why it is out |
|---|---|---|
| `rep_record_payment` | `apps/web/components/money-section.tsx:48` | After C3 the component is imported **only** by `app/office/(shell)/salons/[id]/page.tsx:6`; the rep page no longer renders `mode="rep"` (`git grep MoneySection` on the C3 tree). MJ's ruling 1: no rep money handling. |
| `rep_submit_delivery` | `apps/web/app/app/orders/[id]/deliver/page.tsx:99` | The page is a redirect on C3; C3's log lists it as retired. |
| `rep_attach_signature` | `…/orders/[id]/deliver/page.tsx:153` **and** `apps/web/app/app/deliveries/page.tsx:91` | Both pages are redirects on C3; `Acknowledgement` is now mounted only by the office order page (`app/office/(shell)/orders/[id]/page.tsx:405`). |

### 2.4 Two more that were already dead on main (independent of C3)

| `OutboxFn` | Fact | Evidence |
|---|---|---|
| `record_count` | **No rep call site exists.** The plan's Task 9 ("`record_count` … in the close dialog") describes UI that does not exist. | `git grep record_count origin/main -- apps/web` → `app/office/(shell)/stock/levels/page.tsx:316` only; `CloseDay` (`rep-day.tsx:300-347`) calls `rep_check_out` alone |
| `rep_check_out` + daily close | The plan's Task 9 Step 3 ("Check-out stays blocked locally until the daily close item exists … mirroring the server rule") is stale: migration `supabase/migrations/20261118120000_rep_day_no_bag_count.sql` removed the count requirement — "Remove manual bag count requirement from field rep shift check-in and check-out" — and `rep_check_out` no longer reads `stock_count`. Re-imposing it in the UI would invent a rule the database no longer has. | `20261118120000_rep_day_no_bag_count.sql:1-3` and the redefined `rep_check_out` body (`…:64-83`) |

### 2.5 Resulting wire list

**7 functions, 8 call sites:** `rep_check_in`, `rep_check_out`, `log_visit`, `add_salon_note`,
`rep_create_card` ×2, `create_salon`, `record_demand`.

`OutboxFn` in `types.ts:8-19` keeps the 11 names. Removing the four unreachable ones is not required —
it would edit a shipped type and the 96 specs — but the plan's decision 1 must be corrected in the
same PR (H-25, §6).

---

## 3. THE DECISION GATE

### 3.1 The texts that collide

**(a) Plan, decision 5** — `docs/plans/in-progress/2026-11-08-p1-09-offline-rep-app.md`:

> "The server may move a record earlier than receipt by at most **48 hours**, never later (a future
> time counts as now). The value is a proposal for MJ to approve."

**(b) Plan, Task 1 interface** — same file:

> "`app.capture_day(p_at timestamptz) returns date`: the Karachi calendar date of
> `least(coalesce(p_at, now()), now())`. Raises `22023` **"the captured time is too old to sync (48
> hours)"** when `p_at < now() - interval '48 hours'`."

and Task 1 Step 5: "a DEVIATION entry (the convention "server time authoritative" is bent, bounded to
48 h, earlier only), the doc line in `docs/06-security-plan.md` or `docs/04-domain-model.md`…".

**(c) MJ's decision** — `docs/decisions/2026-11-19-mj-answers.md:15-21`:

> "## P1-09 task 1 / B-31(c) — how long an offline check-in stays valid
> **Asked:** how long an offline rep action stays valid after it is recorded, including a rep working
> past midnight.
> **MJ:** "a check will stay valid for an hour"
> **Decision:** an offline check-in stays valid for **1 hour** after capture, not 48 hours. This
> unblocks P1-09 plan task 1 (rep day from captured time)."

Follow-up 3 of the same file (`:129`):

> "**B-31(c):** the P1-09 plan (…, decision 5) still proposes 48 hours; **change it to 1 hour with plan
> task 1**."

**(d) Board row** — `docs/ACTIVITY.md:359`:

> "plan task 1 (rep day from captured time) unblocked: an **offline check-in stays valid for 1 hour
> after capture** (docs/decisions/2026-11-19-mj-answers, B-31 c); tasks 6 to 9 not started"

**(e) The hard rule the plan says it bends** — `docs/ACTIVITY.md:148`:

> "| H-09 | **Server time is authoritative.** `created_at`/`recorded_at` come from the database. Client
> timestamps are stored in separate columns as evidence only. |"

**Existing DEVIATION for this convention: none.** Searched every `docs/log/*.md` header for `·
DEVIATION` (18 hits, all unrelated: P1-18 signup, P1-19 catalogue, archive L-0010…L-0357) and
`docs/log/archive.md` for the convention — no entry mentions `capture_day`, a captured-time day, or a
48-hour window. `git grep capture_day|on_hand_as_of origin/main -- supabase` returns nothing: the
Task 1 migration does not exist.

### 3.2 Analysis — why the 48 h DEVIATION cannot block C5

1. **C5 changes no server code.** The slice's own deliverables are `submit()` at seven call sites,
   `startSync` mount, rejection wording, one browser spec. Nothing there writes a timestamp rule, a
   migration or a function. The DEVIATION is Task 1's, and Task 1 is PR S in the plan's own split
   ("PR | S | 1 | No (server only)…").
2. **The alignment row's parenthetical is a dependency *label*, not a fact about the code.** Two of
   C5's four deliverables (wiring, status) have no server dependency at all; only Task 9's
   *cross-midnight* and *slow-clock* acceptance cases do, and those are Task 1's own test list.
3. **H-09 is narrower than the plan claims.** H-09 is about `created_at`/`recorded_at`. Task 1 would
   change *which Karachi day* a row belongs to (`rep_day.day`, `visit.rep_day_id`) and an as-of bag
   figure; `created_at` still comes from `now()`. So the "bend" is real but narrower than "server time
   is authoritative" — say so in the Task 1 DEVIATION so the doc edit is proportionate.
4. **MJ has decided the rule.** The only open question is exact semantics (§3.3), which changes no
   line of C5.

### 3.3 What Task 1 must still settle (carried, not blocking C5)

The 1-hour decision is ambiguous in one way that matters, and the plan's 48 h test matches neither
reading:

- **Reading A (refuse):** any action whose captured time is > 1 h old is refused. This breaks NFR-01's
  "run a whole day with no signal": `app.my_open_day_id()` looks up `d.day = app.karachi_today()`
  (`supabase/migrations/20261028070000_visits.sql:113-117`), so a check-in captured at 09:00 and
  synced at 17:00 would be refused and every later `log_visit` would raise
  `'check in before logging visits (PIP-09)'` (`visits.sql:230`).
- **Reading B (bound only the day move):** a capture hours old still resolves to *today* (no change);
  only the past-midnight carry is limited to 1 h. This answers the question B-31(c) was asked about
  ("a rep working past midnight Karachi time loses the open day") and preserves NFR-01.

Under B, today's actual failure modes are:
- a check-in captured 23:50 and synced 00:05 **silently lands on the new day** (`rep_check_in` inserts
  `day = app.karachi_today()`, `20261118120000_rep_day_no_bag_count.sql:53-56`);
- a visit captured 00:05 against a day opened *yesterday* is **refused** — `my_open_day_id()` finds no
  open day today, so `visits.sql:230` raises `check in before logging visits (PIP-09)`.

Both are honest, visible outcomes once C5 wires the outbox (the second appears under "Needs
attention" in the database's words). Neither is fixed by C5.

### 3.4 Gate answer

- **C5: GO.** No DEVIATION, no migration, no MJ approval needed to start (H-19 is not triggered: no
  hosted project and no migration).
- **Task 1 (a later slice, PR S): STOP at a BLOCKER for MJ** on Reading A vs B, and correct decision 5
  + Task 1's test list from 48 h to 1 h in the same PR. BLOCKER text ready to paste: §9.

---

## 4. The wiring seams

### 4.1 `submit()` must hand back the refusal's words

`submit` returns `Promise<"sent" | "queued" | "rejected">` (`index.ts:197`) and the item's `error` is
readable only by re-listing the store. §6 rule 3 of the alignment plan requires "the database's own
refusal wording" on every data surface, and the C5 row says "rejection surfaced with the database's
words". Nothing calls `submit` yet, so the cheapest correct change is to widen the return:

```ts
type SubmitOutcome = { outcome: "sent" | "queued" | "rejected"; error: string | null };
```

`index.ts:203-207` already reads the stored item after the race; return `item.error` there. No spec
touches `submit`, so this breaks nothing.

### 4.2 What each state must show (per mutation)

| State | Must render | Must **not** render |
|---|---|---|
| `sent` | the page's existing success line (`"Visit recorded: …"`, `"Checked in. Have a good day."`) and a reload from the server | — |
| `queued` | `Saved on this phone. It will be sent when the signal is back.` **plus** what it was (`Visit`, `Note`, …) and, where the page has a list, a "Waiting to send" row | the server-success line. Today all four forms reuse it: `done()` at `salons/[id]/page.tsx:70-73` sets the notice *and* reloads; `VisitForm` calls `onDone` at `:270`; `NoteForm` at `:322`; `CardForm` at `:386`; `lost-demand.tsx:118` sets "Lost demand recorded." then `loadRecent()` at `:119` |
| `rejected` | `The server refused it: {error}` in an alert, exactly as `outbox/page.tsx:128` does, plus a link to `/app/outbox` | a generic "Something went wrong" |
| throw (storage blocked/full) | the thrown message (`store-idb.ts:25-26`: "This browser will not store data on the phone…") | "Saved" — plan Step 3, already implemented |

### 4.3 Per-mutation notes that will bite

1. **`rep_check_in` (`rep-day.tsx:169`)** — after a queued check-in the page reloads `my_day`, still
   gets `null`, and re-renders **"Start your day"** (`:159-182`). The rep will tap again. The second
   item is harmless at the database (`rep_check_in` returns the open day, idempotent per day, not per
   `client_id` — `20261118120000…:41-45`), but the UI must show a "check-in is waiting" state read from
   `listItems()` (a pending `rep_check_in`). `position()` is awaited before the call (`:166`); with no
   GPS fix it submits `null` lat/lng, which the server accepts.
2. **`rep_check_out` (`rep-day.tsx:329`)** — add no daily-close gate (§2.4). A queued check-out after
   midnight will be refused by the server ("no day to close: check in first") until Task 1 lands; that
   is correct behaviour and a good rejection case for the spec.
3. **`log_visit` (`salons/[id]/page.tsx:258`)** — GPS is required client-side (`:257` throws before
   queueing). Rotate `clientId` only after `sent`/`queued`, never after a rejection (Retry must reuse
   the same id).
4. **`create_salon` (`salons/new/page.tsx:45`)** — on success it navigates to the new salon (`:60`). A
   queued salon does not exist yet, so navigate to `/app/salons` and say it is waiting (plan Task 8
   Step 3). `p_id` is the item id (`:46`).
5. **`rep_create_card`** — two sites (`salons/[id]:376`, `order-notes:174`). Both show the database's
   words today; a queued card must say the office cannot see it until it sends.
6. **`record_demand` (`lost-demand.tsx:106`)** — `loadRecent()` (`:119`) reads the server, so a queued
   demand disappears from the list the rep just filled. Show it as waiting.
7. **Storage blocked** — `openIdbStore()` throws `NO_STORAGE` when `indexedDB` is undefined
   (`store-idb.ts:54-57`). Pages must catch and show it, never swallow.

### 4.4 Where `startSync` mounts

`apps/web/app/app/layout.tsx` is a client component (`:1`) wrapping every `/app` route:
`UNGATED = {"/app", "/app/login"}` (`:11`), gate effect at `:42`, early return at `:65`.

Mount a `<OutboxSync />` (or a `useEffect` returning `startSync()`'s stop function) **in `RepPages`,
above the early returns**, so it survives the gate's re-renders and stays mounted across client-side
navigation. Skip only `/app/login`:

```ts
useEffect(() => {
  if (path === "/app/login") return;
  return startSync();
}, [path]);
```

`startSync` (`index.ts:255-274`) already listens for `online`, `visibilitychange`, a 30 s interval and
calls `storage.persist()`. It is safe with no session: `runDrain` returns `held` and sends nothing
(`index.ts:154-158`). Do **not** mount it in `app/app/page.tsx` (Today): it would stop on navigation.

Status surface: a small `components/outbox-status.tsx` using `subscribe()` (`index.ts:243-250`) that
shows `N waiting` + `Needs attention (n)` and links to `/app/outbox`. Keep it text-only: NFR-02's
bundle assertion is real (`apps/web/e2e/rep-login.spec.ts:34`, "< 300 KB"); the last measurement was
201.4 KB (2026-11-11, sign-out log), so there is room but no licence to add a dependency.

### 4.5 Sign-out wipe × the 1-hour captured-time rule

They do not conflict; they meet at one sentence:

- `signOutRep` counts **every** unsent item for the login (`sign-out.ts:48`, `countOf`), asks with
  that count (`sign-out.ts:95-104`), and on confirm wipes that login's items, history and sealing key
  (`store-idb.ts:268`), then forgets the remembered id (`index.ts:290`).
- Under B-31(c) an item captured on a **previous** Karachi day is not "still valid": a queued check-in
  that crosses midnight will sync as the new day's check-in, and a queued visit against yesterday's day
  will be refused. So the sign-out prompt — "Signing out removes them from this phone for good, and
  they will never be sent" — is accurate and must not be softened into "they will be sent later".
- The wipe must stay **before** `endSession` (it is: `sign-out.ts:77-83`), because after the session
  ends the phone can no longer identify whose rows to remove.

C5 changes none of this; it only makes the queue non-empty for the first time, which is when the
prompt will actually fire. Add that to the browser spec (§5.3).

### 4.6 The double-tap / two-tab question

`submit()` writes first, then races the drain against 4 s (`index.ts:203-211`). Two tabs each call
`submit` and each `startSync` → the Web Lock (`index.ts:149-152`, `kiran.outbox.drain`) makes one drain
win and the other return `"busy"` → `{sent:0,…}` (`drain.ts:131-134`). Each item still goes once
because the database is idempotent on `client_id` (H-08). The browser spec should assert exactly one
row after two tabs drain (§5.3).

### 4.7 The one real dependency on Task 6

The plan's Task 8 Step 1 asks for "**reload while offline** and the queue survives (proves the
IndexedDB store)". Without a service worker, an offline reload of `/app/outbox` is the browser's error
page — no HTML, no JS, nothing to assert. Options, in order of preference:

1. Run Task 6's spike first (30–60 min). If it goes, include the shell and do the true offline reload.
2. If the spike fails (the plan says stop and ask MJ), prove persistence **without** an offline reload:
   after capturing offline, block only the RPC endpoint at the route level
   (`page.route("**/rest/v1/rpc/**", r => r.abort())`), reload (assets load, nothing syncs), assert the
   count is unchanged, then unblock and assert the drain. This is a deliberate network cut for one
   step, not a mocked success — every row assertion afterwards still runs against the real database.

Do not quietly drop the assertion; either run it or record the no-go.

---

## 5. Test plan

### 5.1 Runnable on this host (no Docker, no Supabase stack)

| Check | Command | Notes |
|---|---|---|
| Typecheck | `pnpm typecheck` | covers the `supabase/tests` tsconfig too |
| Lint | `pnpm lint` (biome ci) | baseline 42 warnings / 38 infos — must stay exactly that |
| Build | `pnpm -C apps/web build` | proves the mount did not break a server/client boundary |
| Governance | `node scripts/activity-log-check.mjs origin/main` and `node scripts/agent-preflight.mjs` | before the first commit and again at the end |
| Node specs | `pnpm -C apps/web exec playwright test e2e/outbox-*.spec.ts` | pure Node: no browser binary. It *does* start the config's `webServer` (`playwright.config.ts:37-47`), i.e. a production build — the same binary CI's `rep PWA browser tests` job runs, minus the browser |
| New Node spec | `pnpm -C apps/web exec playwright test e2e/outbox-actions.spec.ts` | §5.2 |

Not runnable here: `pnpm -C apps/web test:e2e` as a whole (needs Chromium, not installed);
`pnpm db:test` is **not needed** (no migration in C5); `playwright.stack.config.ts` refuses to start
without a local stack (`apps/web/playwright.stack.config.ts:8-12`).

### 5.2 New Node spec — `apps/web/e2e/outbox-actions.spec.ts`

Extract the argument builders into `apps/web/lib/outbox/actions.ts` (pure, no `window`) and test them
here. This is the only part of C5's wiring provable without a browser, and it removes the
`new Date().toISOString()` calls from components:

- `checkIn({counted: [], lat, lng, at})` → `{p_counted: [], p_lat, p_lng, p_at_client: at}`;
- `checkOut(at)` → `{p_at_client: at}`;
- `visit({clientId, salonId, outcome, lat, lng, notes, at})` → keys exactly as `VisitForm` passes them
  (`p_client_id`, `p_salon_id`, …), `at` never rewritten;
- `note`, `card`, `salon`, `demand` likewise, each with its own `p_*_at_client` / `p_created_at_client`
  key (they differ: `salons/new:58` `p_created_at_client`, `lost-demand:113` `p_captured_at_client`,
  `log_visit:264` `p_arrived_at_client`);
- one assertion per builder that two calls with the same `at` keep the same string, and that no builder
  defaults `at` to `Date.now()` (the plan's "capture time is taken when the rep taps").

### 5.3 The browser spec — `apps/web/e2e-stack/outbox-offline.spec.ts` (CI-only)

Joins the existing suite with **no config change**: `playwright.stack.config.ts` has
`testDir: "./e2e-stack"`, `fullyParallel: false`, `workers: 1` (`:15-17`), and CI runs
`pnpm -C apps/web exec playwright test -c playwright.stack.config.ts` over the whole directory
(`.github/workflows/ci.yml:219`). A new file is picked up automatically.

**Setup hazard (found; the obvious implementation fails):** Playwright runs files alphabetically with
one worker, so `office.spec.ts` runs **before** `offline.spec.ts` ("office" < "offline"). `office.spec.ts`
checks Rep One out (`office.spec.ts:1471`), and `app.rep_check_in` then refuses a second check-in that day — "today's
day is already closed" (`20261118120000_rep_day_no_bag_count.sql:42-45`). So the new spec must **not**
reuse Rep One's day. Use the seeded `rep2` (`scripts/e2e-stack-seed.mjs:30`, pending device `:211`) and
set it up itself, as `p130-screens.spec.ts` already does for its own rep:

1. register a device for `rep2` and approve it as owner (SQL through `KIRAN_STACK_DB_URL`, pattern at
   `p130-screens.spec.ts:439`; `app.approve_device` is office, AAL2);
2. give `rep2` a territory and area (`app.office_upsert_territory` / `office_upsert_area` /
   `office_assign_territory`, `supabase/migrations/20261028060000_salons.sql:314`) and one approved
   salon in it (`created_by = rep2`, so `rep_holds_salon` reaches it);
3. sign in through the real `/app/login` with the Mailpit code (copy the loop that starts at
   `office.spec.ts:258`), grant `geolocation` (as `office.spec.ts:557` does);
4. `test.setTimeout()` well above the 60 s config timeout (`:18`) for the 60 s sync assertion.

**What it must assert — designed so it cannot pass while nothing syncs:**

1. **Baseline read through the database, not the app:** `select count(*) from public.visit where
   rep_id = $rep2` via `pg`, recorded before capture.
2. **Offline capture:** `context.setOffline(true)`; check in; log a visit; add a note; record a lost
   demand; create a salon. Each form must say *saved on this phone*, not the server's success line.
3. **The queue:** `/app/outbox` shows `Waiting (5)` (`data-testid="outbox-waiting-count"`,
   `page.tsx:99`) and `Needs attention (0)`.
4. **Persistence** (§4.7): a true offline reload (needs Task 6) or the RPC-cut reload; the count must
   be identical after it. A module-level array would pass step 3 and fail here.
5. **Two tabs, one send:** open a second page on `/app/outbox`; go online; both kick a drain; assert
   exactly **one** row per `client_id` in the database (not in the UI).
6. **Sync:** `setOffline(false)`; within 60 s `Waiting (0)`; then, **independently of the app**:
   `select count(*) from public.visit where client_id = $uuid` = 1, the `rep_day` row exists and is
   open, the note row exists, the salon exists with `approval_status='pending'`, the `demand_signal`
   row exists. This is the assertion that "nothing syncs" fails: a fake success line cannot create
   rows, and the count can only reach 0 through `drain.ts:108`, which removes an item **after** a
   successful send.
7. **Rejection with the database's words:** check out, then queue a visit offline (the server now has
   no open day). Go online. Assert `Needs attention (1)` and the exact string
   `check in before logging visits (PIP-09)` (`visits.sql:230`), and assert the database has **no** row
   for that `client_id`. Retry keeps it there (same id, same refusal).
8. **Sign-out prompt:** with one item still unsent, sign out; assert the confirm text names the count
   (`sign-out.ts:95-104`), that cancelling keeps the item, and that confirming wipes it (`Waiting (0)`
   on the next sign-in).

**Without weakening the suite:** no `test.skip`/`.only`, no edits to `office.spec.ts`, no shared mutable
module state (the existing `repPhone` variable at `office.spec.ts:99` is already an order-dependency —
do not add a second one), and every refusal assertion uses the literal database string, not a regex on
app copy.

### 5.4 What is CI-only

- Everything in §5.3 (needs the Supabase stack; `playwright.stack.config.ts:8-12` throws on a non-local
  URL, and CI starts the stack at `.github/workflows/ci.yml:207`).
- The office-browser job is **red on main**; PR 136 (green, unmerged) is the fix. A C5 PR will show that
  job red for reasons unrelated to C5 — state it in the log and the handoff.

---

## 6. Ordered task list

One branch, one worktree, one log entry, one board row (P1-48 — next free; `git grep P1-48 origin/main
-- docs/ACTIVITY.md` returns nothing and the board's last P1 row is P1-39).

| # | Task | Files | Gate |
|---|---|---|---|
| T0 | Worktree + protocol | `git worktree add -b feat/rep-outbox-wiring C:/Users/moizjmj/K/.worktrees/outbox origin/main`; `pnpm install --frozen-lockfile`; `pnpm agent:preflight`; new `docs/log/2026-11-22-fe-rep-outbox-wiring.md` (TASK) + `docs/ACTIVITY.md` row P1-48 `IN PROGRESS` | preflight exit 0 |
| T1 | `submit()` returns `{outcome, error}` | `apps/web/lib/outbox/index.ts:197-212` | typecheck |
| T2 | Pure argument builders | new `apps/web/lib/outbox/actions.ts`; new `apps/web/e2e/outbox-actions.spec.ts` | new spec green |
| T3 | Mount + status | `apps/web/app/app/layout.tsx:37-65`; new `apps/web/components/outbox-status.tsx`; `apps/web/app/app/page.tsx` (keep the link) | build; bundle spec untouched |
| T4 | Wire the day | `apps/web/app/app/rep-day.tsx:165-177`, `:325-337` (add no gate, §2.4) | typecheck |
| T5 | Wire the salon page | `apps/web/app/app/salons/[id]/page.tsx:251-276`, `:309-328`, `:371-392`; split `done()` (`:70-73`) into sent/queued | typecheck |
| T6 | Wire order notes, new salon, lost demand | `apps/web/app/app/order-notes/page.tsx:167-190`; `apps/web/app/app/salons/new/page.tsx:40-65` (no `location.assign` on queued); `apps/web/components/lost-demand.tsx:95-125` | typecheck |
| T7 | Browser spec | new `apps/web/e2e-stack/outbox-offline.spec.ts` | CI office-browser on the pushed head |
| T8 | Records | P1-48 row → `IMPLEMENTED — NOT VERIFIED` (then `VERIFIED` only with the green CI run id + `**Self-verification:**`); update P1-09's row; DEVIATION entry; correct the plan's decision 1 and Task 9 | `node scripts/activity-log-check.mjs origin/main` |
| T9 | Checks + push | typecheck, lint, build, activity check, preflight; push; **no PR, no merge** | all green except the known red office-browser on main |

**DEVIATION entry (one file, two numbered items):**
1. the plan's decision 1 lists 10 mutations (+`record_count`); C5 wires 7 because C3 retired
   `rep_record_payment`/`rep_submit_delivery`/`rep_attach_signature` per MJ's 2026-11-20 ruling, and
   `record_count` has no rep call site;
2. the plan's Task 9 Step 3 check-out gate is dropped: migration `20261118120000_rep_day_no_bag_count`
   removed the daily-close requirement (`rep_check_out` has no count check).

Both are doc-vs-code divergences, so the plan file is edited in the same commit (H-25).

---

## 7. File map

**Modified**

- `apps/web/lib/outbox/index.ts` — `submit` return shape + error
- `apps/web/app/app/layout.tsx` — mount `startSync` (skip `/app/login`)
- `apps/web/app/app/rep-day.tsx` — check-in, check-out
- `apps/web/app/app/salons/[id]/page.tsx` — visit, note, card, `done()` split
- `apps/web/app/app/order-notes/page.tsx` — card (second site)
- `apps/web/app/app/salons/new/page.tsx` — create salon routing
- `apps/web/components/lost-demand.tsx` — demand
- `apps/web/app/app/page.tsx` — status line/count (optional; keeps the existing link)
- `docs/ACTIVITY.md` — P1-48 row; P1-09 note
- `docs/plans/in-progress/2026-11-08-p1-09-offline-rep-app.md` — decision 1, Task 9 list

**New**

- `apps/web/lib/outbox/actions.ts` — pure `p_*` argument builders
- `apps/web/components/outbox-status.tsx` — waiting count, last sync, Needs attention
- `apps/web/e2e/outbox-actions.spec.ts` — Node
- `apps/web/e2e-stack/outbox-offline.spec.ts` — CI-only browser journey
- `docs/log/2026-11-22-fe-rep-outbox-wiring.md` — TASK
- `docs/log/2026-11-22-rep-outbox-wiring-deviation.md` — DEVIATION

**Untouched on purpose:** `supabase/**` (no migration), `apps/web/lib/outbox/{classify,queue,drain,crypto,store-idb,access,sign-out,gate}.ts` (shipped and green; T1 touches `index.ts` only), `apps/web/e2e/outbox-*.spec.ts` (96 tests stay as they are), `apps/web/e2e-stack/office.spec.ts`.

---

## 8. Risks and calls I made

| # | Risk / call | Basis |
|---|---|---|
| 1 | C5 cut from `origin/main`, not stacked on C3 | Program rule ("one branch cut from origin/main"; the plan's Global Constraints say "no stacked PRs"). C3 touches `salons/[id]/page.tsx` only in the import and render section; C5 touches the forms — different hunks, clean merge expected. State it in the log. |
| 2 | Wiring only the 7 survivors means, on main alone, the retired pages stay online-only until C3 merges | That is the intended end state after C3; wiring a surface MJ retired would be thrown away and would contradict the ruling |
| 3 | Task 6 (shell) and Task 7 (cache) deferred | Task 6 is a no-go-gated spike; Task 7 rewrites 7 read sites. Neither is in the C5 row's deliverable list. If MJ wants the full "installable, readable offline" promise in one PR, that is a different slice — say so, do not silently absorb it |
| 4 | `record_count` never wired | No rep call site (`stock/levels:316` is office), and the server rule it served was deleted by `20261118120000` |
| 5 | Browser spec sets up its own rep (`rep2`) | Day-collision hazard: `office.spec.ts` closes Rep One's day and `rep_check_in` refuses a second check-in that day |
| 6 | `submit`'s return shape changes | Zero callers today; the alternative (re-list the store in each page) costs an extra IDB read and more code |

**Assumptions** (log them; A-numbers are MJ's to assign): the seven mutations are the intended C5 scope;
the C5 row's four deliverables outrank its "tasks 6–9" label; Task 1 stays a separate PR (the plan's own
PR S).

---

## 9. BLOCKER text — for the Task 1 slice, NOT for C5

Use only if C5 is ever re-scoped to include Task 1, or when the Task 1 slice starts. Header must follow
`ACTIVITY.md` Appendix C (ASCII apart from `·`).

```
# 2026-11-22 16:00 PKT · <agent> · <model> · branch <branch> · BLOCKER

**Task:** P1-09 plan task 1 (rep day from the captured time), the server half (PR S).

**Question for MJ:** B-31(c) says "a check will stay valid for an hour". Which does that mean?
  (A) Refuse any action whose captured time is more than 1 hour old ("too old to sync").
  (B) Only bound how far back the server may move a record's Karachi day: a capture hours old still
      lands on today, and only the past-midnight carry is limited to 1 hour.

**Why it stops work:** the two readings give different code, different tests and different product
behaviour, and the plan text matches neither.
  - (A) breaks NFR-01's "a whole day with no signal": app.my_open_day_id() looks up
    d.day = app.karachi_today() (supabase/migrations/20261028070000_visits.sql:113-117), so a check-in
    captured at 09:00 and synced at 17:00 would be refused and every later log_visit would raise
    "check in before logging visits (PIP-09)" (visits.sql:230).
  - (B) keeps NFR-01 and answers the question B-31(c) was asked about ("a rep working past midnight
    Karachi time loses the open day").

**What the documents say today (they disagree):**
  - plan decision 5: "The server may move a record earlier than receipt by at most 48 hours"
    (docs/plans/in-progress/2026-11-08-p1-09-offline-rep-app.md);
  - plan task 1: refuses p_at < now() - interval '48 hours' with 22023;
  - MJ, docs/decisions/2026-11-19-mj-answers.md:21: "an offline check-in stays valid for 1 hour after
    capture, not 48 hours";
  - the same file, follow-up 3: "change it to 1 hour with plan task 1";
  - docs/ACTIVITY.md:359 (P1-09): "an offline check-in stays valid for 1 hour after capture";
  - H-09 (docs/ACTIVITY.md:148) says server time is authoritative.

**No DEVIATION entry exists yet** for this convention (searched every docs/log/ header for
"· DEVIATION" and docs/log/archive.md; nothing on capture_day or a captured-time window).

**Options:** A, B, or a third rule MJ states. Under either, the plan's decision 5 and Task 1's test list
are corrected from 48 h to the decided window in the same PR (H-25), and the DEVIATION records that only
the day assignment moves, not created_at/recorded_at.

**Default meanwhile:** none needed — C5 (the outbox wiring) ships no server behaviour and does not
depend on this answer. Nothing is blocked until Task 1 starts.

**Evidence:** as quoted above; app.capture_day and app.on_hand_as_of do not exist
(git grep capture_day|on_hand_as_of origin/main -- supabase → empty); the newest migration is
20261121130000_catalogue_availability.sql.
```
