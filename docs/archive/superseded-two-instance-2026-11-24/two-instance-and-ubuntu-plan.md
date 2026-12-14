# Plan of record — two Supabase instances and Ubuntu readiness

**Adopted:** 2026-11-24, replacing the draft `implementation_plan (6).md` (byte-identical to `implementation_plan-gemini.md`, sha256 `0e9dd61…`). The draft's intent is kept; its factual errors are corrected below, because a plan that describes a repository state that does not exist cannot be executed.

The instance contract itself lives in [docs/deploy/supabase-instances.md](../deploy/supabase-instances.md). This file is the work order; that file is the reference.

**Base repository (decided 2026-11-24, P1-52):** this repository, `kiran-dms`, is the base of record. `kiran-dms-google` is a harvest source, not a base — 8 commits with no shared ancestry, a squashed snapshot, and no log or CI record, against 103 commits, 65 database test files and 155 log entries here. Its six genuine advantages (Google sign-in, offline caching, per-RPC flags, route-map popups, low-stock UI, three extra browser suites) are enumerated in `docs/log/2026-11-24-decision-base-repository.md` and become separate slices against `main`. Nothing in this plan assumes a merged history between the two repositories.

## 1. What this plan decides

1. Kiran DMS runs on **two Supabase projects and no others**: `field` (`mbtrgtacikkqfyffbgbb`) for the rep PWA `/app`, and `kiran-dms` (`nwxidylbfeciungrqdkm`) for central auth, office, salon portal, invites and the shop. Decided by MJ on 2026-11-24.
2. **Auth is central on `kiran-dms`.** The field project never issues a session; a field request carries the kiran-dms bearer token.
3. **Routing is a single rule in code**, not a per-deployment switch: `/app` goes to `field`; everything else goes to `kiran-dms`. It lives in `apps/web/lib/supabase/instances.ts` and is observable as the `x-kiran-instance` response header.
4. **Field routing is opt-in and currently off.** Supplying field credentials does not route traffic there; `NEXT_PUBLIC_FIELD_INSTANCE_ENABLED` does, and only after the two gates in §4 are met.

## 2. What is already done

Built and verified in the deployment copy (`kiran-dms-deploy`, branch `feat/two-instance-flags`, commits `a918d21` and `2988ed4`). It is **not** in this repository's history yet; porting it is step 1 of §3.

| Piece | Where it was built | Evidence |
|---|---|---|
| Routing rule and flag functions | `apps/web/lib/supabase/instances.ts` | 18 unit tests pass |
| Auth-instance view, validators moved | `apps/web/lib/env.ts` | `pnpm typecheck` exit 0 |
| Field client with token bridging | `apps/web/lib/supabase/browser.ts` | typecheck; not yet consumed by a page |
| `x-kiran-instance` tag and gating | `apps/web/proxy.ts` | 5 Playwright tests |
| Contract document | `docs/deploy/supabase-instances.md` | ported with this plan |
| Ubuntu bootstrap and runbook | `docs/deploy/ubuntu-runbook.md` | toolchain installed and used |

Full suite in that copy: 42 unit tests, 119 Playwright tests, lint and typecheck clean, `activity:check` OK.

## 3. What remains, in dependency order

1. **Port the code into this repository.** Done 2026-11-24 (P1-51): `instances.ts` and its 18 unit tests, the `env.ts` view, the `browser.ts` field client and the `proxy.ts` tag are in `main`'s tree on branch `docs/execution-map-reconciliation`; `pnpm typecheck` exits 0 and `pnpm -C apps/web test` reports 42 passed. The browser suite was not run here because no page consumes the field client yet.
2. **Gate A — field schema.** Confirm that `mbtrgtacikkqfyffbgbb` carries the Kiran migrations. A read-only hosted check needs MJ's approval (H-19); until then the field project is unproven and nothing routes to it.
3. **Gate B — cross-project token trust.** The field project must accept tokens signed by `kiran-dms`. That is a hosted signing-key setting, MJ's to make. Until it is set, a bridged call fails as unauthenticated, which is safe but useless.
4. **One consumer.** A page under `/app` calls `supabaseFieldBrowser()` for its data, so the seam has a caller rather than only a test.
5. **CI.** Run `e2e/supabase-instances.spec.ts` in the existing browser job; keep `service-role-scan --bundle` as the only key gate.
6. **Ubuntu runbook** lands in `docs/deploy/` and is exercised by whoever runs the next deployment.

## 4. Corrections to the source draft

Each of these was checked against `origin/main` at `b3e59a2` on 2026-11-24.

| Draft claim | Reality |
|---|---|
| Google Sign-In redirect with `surface=field` | There is no Google OAuth in the app. Sign-in is email one-time code (`signInWithOtp`) on `/app/login`, `/salon/login` and `/office/login`. No page passes a `surface` parameter. An e2e test for it would test nothing. |
| Public storefront `/shop` with binary stock badges labelled "Not available" | `/shop` and `/shop/[slug]` do exist on main (ported in `9ef6f79`) and do carry a binary badge, but the label is **"Out of stock"**, not "Not available"; the salon page uses "Not available". No numeric stock field appears in either shop page. A test asserting the draft's wording would fail. |
| Remove synthetic `new Response(...)` fetch stubs from `browser.ts` and `server.ts` | They are already gone. A repository-wide search for `new Response(`, `customFetch` and `placeholder-staging` returns nothing. The draft describes a state that no longer exists. |
| `env.ts` rewrites short keys to `placeholder-staging-*` | Already removed before this work; `env.ts` validates URLs and rejects placeholder brackets instead. |
| Exported constants hard-coding both hosted URLs inside the modules | Kept as **defaults**, not as the only source: every pair is overridable by its `NEXT_PUBLIC_*` variable, so a local stack or a test build cannot be pointed at a hosted project by accident. |
| `npm run` for every check | This repository is pnpm-only (`packageManager: pnpm@10.33.4`); `npm run` is not used and must not be introduced. |
| "Over 130 automated Playwright tests" | Understated rather than wrong: this repository declares 172 test declarations (118 in `apps/web/e2e/` across 15 spec files, 54 in `apps/web/e2e-stack/`). The deployment copy that carries the two-instance work ran 119 of them. Quote the measured number for whichever suite you mean. |
| Cross-instance bearer bridging presented as working | The mechanism is implemented; whether `field` accepts the token is a hosted setting that has not been confirmed. It is a gate (§3.3), not a finished feature. |

## 5. Crosscheck against kiran-dms-google

MJ asked for the plan to be crosschecked against `https://github.com/ethancrystal/kiran-dms-google` on 2026-11-24. The repository is private: an unauthenticated API call answers 404 and `git ls-remote` stops at a credential prompt. The GitHub connector read it directly, so this is a direct crosscheck, not an inference from the ported commits.

What it contains:

| Checked in kiran-dms-google | Result |
|---|---|
| `apps/web/lib/supabase/instances.ts` | Present (4615 bytes), with a **per-RPC** design: `APP_RPC_INSTANCE_FLAGS` registry plus `resolveRpcInstance`, `resolveAuthInstance`, `resolveStorefrontInstance`, `resolveStorageInstance` |
| `apps/web/app/app/login/page.tsx` | Calls `signInWithOAuth({ provider: "google", redirectTo: .../auth/callback?surface=field })`, and uses `detectPostLoginRedirect("field")` |
| Routing granularity | By function name, with explicit flags overriding path heuristics |

Consequence for section 4: the draft was an accurate description of **that** repository and an inaccurate description of **this** one. The "no Google sign-in, no surface parameter" correction is true for `kiran-dms` only, and is now worded that way. The rest of the corrections (fetch stubs, pnpm, shop badge wording, hosted-URL defaults) stand for this repository.

The design difference is recorded rather than resolved: the port keeps the route rule, which needs no registry and cannot rot as RPCs are added; the per-RPC registry is more precise for background and cross-surface calls. Adopting it here is a decision for MJ.

## 6. Out of scope

- `/shop` page work beyond the wording correction above: the pages exist; extending them is P1-35 and is gated by B-54 and B-59.
- Google sign-in: not a Phase 1 requirement; the email one-time code path is what exists.
- Any hosted change: migrations, keys, signing keys, project settings. Those are MJ's (ACTIVITY §10, H-19).

## 7. Verification commands

```bash
pnpm -C apps/web test          # routing rule and resolution precedence
pnpm typecheck
pnpm lint
pnpm -C apps/web test:e2e      # instance tag, redirects, security headers
node scripts/service-role-scan.mjs --bundle apps/web/.next/static
pnpm activity:check
```

Route-level proof without a browser:

```bash
curl -sI http://localhost:3000/app/login    | grep -i x-kiran-instance   # field
curl -sI http://localhost:3000/office/login | grep -i x-kiran-instance   # kiran-dms
```