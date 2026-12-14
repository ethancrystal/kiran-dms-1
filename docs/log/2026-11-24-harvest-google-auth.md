# 2026-11-24 01:22 PKT · AutoClaw Agent · Claude · harvest-google-auth · TASK

**Task:** P1-54 (harvest kiran-dms-google slice 2: Google sign-in and role-based redirect; apps/web/lib/auth-redirect.ts, apps/web/lib/client-auth-redirect.ts, apps/web/app/auth/callback/route.ts, apps/web/app/app/login/page.tsx, apps/web/lib/env.ts, apps/web/lib/supabase/browser.ts)

**What / why:** Second harvest slice from the base-repository decision. Brought over: the pure redirect mapper, the browser-side detection that decides where a signed-in user belongs, the OAuth PKCE callback route, the Google button on the rep sign-in, the `supabaseAuthBrowser` alias and the type re-exports google's files expect from `lib/env`.

Adaptations, because the two trees are not the same shape:

- google's browser clients take an instance argument (`supabaseBrowser("field")`). This repository has `supabaseBrowser()` for kiran-dms and `supabaseFieldBrowser()` for field, so `client-auth-redirect.ts` was rewritten against those names rather than changing a signature that 39 call sites depend on.
- google's `server.ts` exposes `supabaseAuthServer()` and `assurance("kiran-dms")`. This repository has `supabaseServer()` and `assurance()` with no argument, so the callback uses those.
- google's callback also reads `my_session` from a server-side field client. This repository has no server-side field client yet, so that fallback is absent and the file says so: a rep whose profile exists only on the field project lands on the surface default rather than on a computed destination. That belongs to the gate work.
- `lib/env.ts` now re-exports `AppSurface` and `SupabaseInstance`, so harvested modules can import types from the same place google does.

The Google button is honest about its precondition: the Google provider must be enabled on the kiran-dms hosted project, which is MJ's action. Until then the button reports an error instead of appearing to work.

**Evidence:** branch docs/execution-map-reconciliation, local commit only; nothing pushed.

```
pnpm typecheck                       -> clean (test workspace, packages/import, packages/shared, apps/web)
pnpm -C apps/web test                -> 2 files, 49 tests passed
pnpm exec biome check --write <six files> -> 2 files reformatted, 2 warnings
```

The two warnings are pre-existing `useButtonType` findings on the two buttons that were already in the sign-in page; the Google button carries `type="button"`.

Not run, and why: the Google flow itself was not exercised in a browser. It needs the provider enabled on the hosted project and a redirected URL registered, both MJ's; a local run would only prove that a disabled provider returns an error, which the code already handles.

**Next / needs:** (1) MJ enables Google on the kiran-dms project and registers the callback URL `/auth/callback`, or says to leave the button out until then. (2) Slices 3 to 6 remain: cachedRpc offline caching, route-map popups and legend, low-stock indicators with migration 20261122030000, and the three browser specs. (3) The field-profile fallback in the callback waits on a server-side field client, which waits on Gate B.