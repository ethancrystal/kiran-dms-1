# 2026-11-24 00:46 PKT · AutoClaw Agent · Claude · two-instance-plan-adopted · TASK

**Task:** P1-50 (adopt the two-instance plan of record; docs/plans/in-progress/2026-11-24-two-instance-and-ubuntu-plan.md, docs/deploy/supabase-instances.md, docs/audit-2026-10-31/execution-map.md, docs/ACTIVITY.md)

**What / why:** MJ supplied `implementation_plan (6).md` and said it should be the new plan. That file is byte-identical to the draft already reviewed (`implementation_plan-gemini.md`, sha256 0e9dd611deb5916fc221f41fbc3a6cb53af2156410b044d372fa07ff86e879d3 for both), so adopting it meant reconciling it, not copying it.

Adopted as the plan of record: two Supabase projects only (field mbtrgtacikkqfyffbgbb for /app, kiran-dms nwxidylbfeciungrqdkm for auth, office, salon portal, invites and shop), central auth, one route-to-instance rule, and field routing off by default behind two gates. The instance contract is ported as docs/deploy/supabase-instances.md, and the execution map now points at the plan as the current work order for this subject instead of the two documents competing.

Corrected in the adopted plan, each checked against origin/main b3e59a2: there is no Google sign-in (email one-time code only, no signInWithOAuth anywhere and no surface parameter); the fetch stubs the draft asks to delete no longer exist (no new Response, customFetch or placeholder-staging anywhere); commands are pnpm, not npm; the measured Playwright count is 119, not "over 130"; the hosted URLs stay overridable env defaults rather than hard-coded constants; cross-instance token bridging is a gate, not a working feature.

One correction was itself corrected during this pass. The first draft of the reconciliation said /shop does not exist; a search of main showed apps/web/app/shop/page.tsx and apps/web/app/shop/[slug]/page.tsx, ported in 9ef6f79. The adopted plan therefore records the accurate defect: the shop badge reads "Out of stock", not the "Not available" the draft asserts, so a test written to the draft's wording would fail. No numeric stock field appears in either shop page.

**Evidence:** branch docs/execution-map-reconciliation off origin/main b3e59a2; local commits only, nothing pushed.

```
sha256sum "implementation_plan (6).md" implementation_plan-gemini.md
  -> identical, 0e9dd611deb5916fc221f41fbc3a6cb53af2156410b044d372fa07ff86e879d3
rg -l signInWithOAuth apps/web            -> (none)
ls apps/web/app/shop                      -> [slug] page.tsx
rg -n "In stock|Not available" apps/web/app/shop
  -> "In stock" / "Out of stock" at page.tsx:97 and [slug]/page.tsx:89
rg -n "on_hand|units|quantity|qty" apps/web/app/shop -> (none)
curl -s -o /dev/null -w "api_status=%{http_code}" https://api.github.com/repos/ethancrystal/kiran-dms-google
  -> api_status=404
ls apps/web/lib/supabase                  -> browser.ts server.ts
rg -l -e mbtrgtacikkqfyffbgbb -e FIELD_SUPABASE apps packages -> (none)
grep -rho "^test(" apps/web/e2e/*.spec.ts | wc -l        -> 118
grep -rho "^test(" apps/web/e2e-stack/*.spec.ts | wc -l  -> 54
node scripts/activity-log-check.mjs       -> OK (2 new log entries, 7 changed files)
```

Not run: pnpm typecheck, lint, unit and Playwright suites in this checkout. This task added and edited Markdown only and installed no dependencies here. The code the plan describes was tested in the deployment copy (42 unit and 119 Playwright tests there), which is stated in the plan rather than implied.

**Crosscheck (MJ, 2026-11-24, second instruction):** `https://github.com/ethancrystal/kiran-dms-google` could not be read. An unauthenticated API call answers 404 (private or renamed) and `git ls-remote` stops at a credential prompt; the environment holds no GitHub credential. The crosscheck therefore ran against the google work already ported into `main`, commits `9ef6f79` and `e13c95a`. That shows no `instances.ts` and no field refs on main, the shop pages present, the reminder API, audit viewer, PWA shell and import parse route present, and no `signInWithOAuth`. Absence in a port does not prove absence in its source, so claims that only concern that repository are recorded as unverified there, not as false.

The test-count correction was itself corrected during this pass. My first reading said the draft's "over 130" was inflated; a count on main shows 118 test declarations under `apps/web/e2e/` and 54 under `apps/web/e2e-stack/`, 172 in all, so the draft understated rather than overstated. The plan now records the measured numbers.

**Next / needs:** (1) Port the P1-48 code into this repository, re-reading the existing browser.ts and proxy.ts before patching (plan section 3, step 1). (2) Gate A: MJ approves a read-only check that mbtrgtacikkqfyffbgbb carries the Kiran schema (H-19). (3) Gate B: MJ sets cross-project token trust so field accepts kiran-dms tokens. (4) Only then does NEXT_PUBLIC_FIELD_INSTANCE_ENABLED become true, in a DECISION entry. (5) The shop badge wording is a one-line defect in the port; it is recorded, not fixed here, because it is outside this task's branch.

Security checklist (tick honestly):
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13) n/a: docs only
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) n/a
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) n/a
[x] Audit trigger present; hash chain verifies (H-17) n/a
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) n/a
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20): the plan quotes project refs, which are public identifiers, and no key value
[x] Governance powers still owner-only + AAL2 (H-15): unchanged by this task
[x] No control weakened, skipped or "temporarily" disabled (H-16)
[x] Docs match code; deviations logged (H-25): seven draft claims corrected against main, one of them corrected twice after a search contradicted the first reading
[x] Tests actually run; real results recorded (H-23, H-24): the searches above; suites stated as not run here