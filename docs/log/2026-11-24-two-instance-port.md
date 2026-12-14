# 2026-11-24 00:57 PKT · AutoClaw Agent · Claude · two-instance-port · TASK

**Task:** P1-51 (port the two-instance work into this repository; apps/web/lib/env.ts, apps/web/lib/supabase/instances.ts, apps/web/lib/supabase/instances.test.ts, apps/web/lib/supabase/browser.ts, apps/web/proxy.ts, docs/ACTIVITY.md)

**What / why:** Step 1 of the adopted plan of record, and the completion verifier's next action: the two-instance code existed only in the deployment copy. Ported into this tree: the routing module and its 18 unit tests (copied), the auth-instance view in `env.ts`, the field client in `browser.ts`, and the `x-kiran-instance` tag in `proxy.ts`.

`browser.ts` and `proxy.ts` already existed here and were re-read before patching rather than replaced, as the plan required; both were identical to the pre-change files in the deployment copy, so the same hunks applied. One tooling note worth recording: `apply_patch` on `proxy.ts` reported `artifact_reference_invalid` but had in fact written the file. The file was re-read and verified instead of being re-patched, so nothing was applied twice.

**Evidence:** branch docs/execution-map-reconciliation, local commit only; nothing pushed.

```
pnpm install --frozen-lockfile   -> Done in 4.5s (3 workspace projects)
pnpm typecheck                   -> exit 0 (test workspace, packages/import, packages/shared, apps/web)
pnpm -C apps/web test            -> 2 files, 42 tests passed (24 existing sheet-import, 18 new instances)
pnpm exec biome check <the five ported files> -> clean
```

Repo-wide `pnpm lint` fails in this checkout, on files this task did not touch: `apps/web/app/office/(shell)/deliveries/page.tsx`, several `packages/import/src/**` files, `scripts/activity-log-check.mjs`, `scripts/service-role-scan.mjs`, `scripts/staging-smoke.mjs` and `supabase/tests/log-check-rulings.test.ts`, all `useTemplate` or `noUselessStringRaw`. `git diff --name-only b3e59a2` lists only the five code files and the docs, so those failures are pre-existing on main and are not fixed here.

Not run in this checkout: `pnpm -C apps/web test:e2e` (needs a production build, about two minutes, and the ported change has no page consumer yet), `pnpm db:test` (no migration changed), and any hosted call.

**Crosscheck against kiran-dms-google (resolves the open request):** the repository is private; the direct API answers 404 and `git ls-remote` prompts for a credential. The GitHub connector read it successfully, so the crosscheck is now direct rather than inferred from the port.

- `apps/web/lib/supabase/instances.ts` **exists there** (4615 bytes) with a different design: a declarative per-RPC registry `APP_RPC_INSTANCE_FLAGS` plus `resolveRpcInstance`, `resolveAuthInstance`, `resolveStorefrontInstance` and `resolveStorageInstance`. It routes by function name, not by route path.
- `apps/web/app/app/login/page.tsx` **does** call `signInWithOAuth` with `redirectTo: .../auth/callback?surface=field`, and uses `detectPostLoginRedirect("field")` and `supabaseAuthBrowser()`.

So the draft was an accurate description of kiran-dms-google and an inaccurate description of kiran-dms. My earlier correction (no Google sign-in, no `surface` parameter) holds for this repository only, and the plan now says so. The design difference is recorded, not silently resolved: this port keeps the route rule, which needs no registry and cannot rot as RPCs are added; the per-RPC registry is more precise for background or cross-surface calls. Whether to adopt it here is a decision for MJ, listed under Next.

**Next / needs:** (1) MJ confirms whether to add per-RPC flags alongside the route rule, as kiran-dms-google has. (2) Gate A: read-only confirmation that mbtrgtacikkqfyffbgbb carries the Kiran schema (H-19). (3) Gate B: cross-project token trust, so field accepts kiran-dms tokens. (4) A page under /app calls `supabaseFieldBrowser` once both gates pass. (5) Run the browser suite in this checkout as part of whichever slice adds that consumer.

Security checklist (tick honestly):
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13) n/a: no migration
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) n/a
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) n/a
[x] Audit trigger present; hash chain verifies (H-17) n/a
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) n/a
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20): project refs only, which are public identifiers
[x] Governance powers still owner-only + AAL2 (H-15): unchanged
[x] No control weakened, skipped or "temporarily" disabled (H-16): the field client cannot accept a session of its own, it only forwards the kiran-dms token
[x] Docs match code; deviations logged (H-25): the google-repo design difference and the plan's correction are recorded
[x] Tests actually run; real results recorded (H-23, H-24)