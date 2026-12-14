# 2026-11-24 01:11 PKT · AutoClaw Agent · Claude · harvest-per-rpc-flags · TASK

**Task:** P1-53 (harvest kiran-dms-google slice 1: per-RPC instance flags; apps/web/lib/supabase/instances.ts, apps/web/lib/supabase/instances.test.ts)

**What / why:** First of the six harvest slices recorded in the base-repository decision. MJ's instruction was to use both repositories and bring the things kiran-dms-google does better into this one. The route rule answers which instance serves a URL; google's registry answers which instance owns a function, which the route rule cannot express for background calls and for names with no surface prefix.

Added, with google's registry taken verbatim so both repositories agree on every function either knows: `APP_RPC_INSTANCE_FLAGS`, `InstanceFlag`, `resolveRpcInstance`, `resolveAuthInstance`, `resolveStorefrontInstance`, `resolveStorageInstance`, plus `STOREFRONT_RPC_INSTANCE_FLAGS` and `STORAGE_BUCKET_INSTANCE_FLAGS`. Precedence is explicit flag, then prefix rule, then the caller's surface. The prefix rule is this repository's addition: google stops at the table, so a function added later with no entry falls through to the surface there too, but with no name-based safety net for the office, owner, manager and salon families.

One deliberate difference from google: the three rep-history functions named `salon_notes`, `salon_visits` and `salon_stages` are flagged field, which is why an explicit flag has to beat the prefix. That is ported exactly, and a test pins it.

**Evidence:** branch docs/execution-map-reconciliation, local commit only; nothing pushed.

```
pnpm exec biome check --write <the two files>   -> clean, no fixes needed
pnpm -C apps/web test                           -> 2 files, 49 tests passed (42 before, 7 added)
pnpm typecheck                                  -> exit 0
```

Not run: the browser and database suites. This slice adds pure functions with no caller yet, so no page or RPC path changed.

**Next / needs:** (1) Slice 2, the auth files: client-auth-redirect.ts, auth-redirect.ts, app/auth/callback, and the Google button on the rep login. Google sign-in additionally needs the Google provider enabled on the kiran-dms hosted project, which is MJ's action and not something code can turn on. (2) Slices 3 to 6 remain: cachedRpc, route-map popups, low-stock, and the three browser specs.