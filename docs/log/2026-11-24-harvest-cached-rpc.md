# 2026-11-24 01:44 PKT · AutoClaw Agent · Claude · harvest-cached-rpc · TASK

**Task:** P1-56 (harvest kiran-dms-google slice 4: cached read RPC; apps/web/lib/read-cache.ts, apps/web/lib/read-cache.test.ts, apps/web/lib/rpc.ts)

**What / why:** Fourth harvest slice, on MJ's answer that the client shape stays as it is: `supabaseBrowser()` for kiran-dms and `supabaseFieldBrowser()` for field, with google's wrapper adapted to them, rather than adopting google's `supabaseBrowser(instance)` and migrating 39 call sites.

Added: `cachedRpc(fn, args, cacheKey, instance?)`, which routes the call through `resolveRpcInstance` and the owning client, remembers a successful answer, and answers from that memory when the network drops, marked `fromCache` with the time. `lib/read-cache.ts` holds the policy on its own, with `isNetworkFailure` deciding what may be answered from cache at all: a refusal is the database's answer and is always re-thrown, never replaced by a remembered value.

Adaptation, stated plainly rather than papered over: google seals its reads into the encrypted IndexedDB cache through `getEncryptedCache` and `putEncryptedCache`. This repository's `store-idb.ts` holds the outbox in a single encrypted record and exposes no generic get/put, so the cache here lives for the tab, not across reloads. Inventing a second encrypted store inside the outbox module would be a change to a security-sensitive file, and it belongs in its own slice with its own review. `cacheKey` must therefore name the user, and the doc comment says so.

One real defect found by the tests: `isNetworkFailure` matched `timeout` but not `timed out`, which is the wording a real client error uses. The pattern was widened rather than the test being loosened.

**Evidence:** branch docs/execution-map-reconciliation, local commit only; nothing pushed.

```
pnpm -C apps/web test   -> 4 files, 66 tests passed (57 before, 9 added)
pnpm typecheck          -> no error lines
pnpm exec biome check --write <three files> -> 1 file reformatted
```

Not run: the browser suite, and no page calls `cachedRpc` yet, so nothing about a rep's real offline behaviour is proven by this slice. The policy is proven; the wiring is not.

**Next / needs:** (1) A page adopts `cachedRpc` (the route or the day page) so the seam has a caller, and the browser suite covers it. (2) The encrypted persistent cache is its own slice, and needs a decision about where it lives. (3) Slices 5 and 6 remain: low-stock indicators, whose migration must be re-dated after 20261122120000 before it can apply in order, and the three browser specs.