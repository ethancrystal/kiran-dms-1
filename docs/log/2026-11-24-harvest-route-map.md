# 2026-11-24 01:31 PKT · AutoClaw Agent · Claude · harvest-route-map · TASK

**Task:** P1-55 (harvest kiran-dms-google slice 3: aspect-preserving route projection; apps/web/lib/route-map.ts, apps/web/lib/route-map.test.ts, apps/web/app/app/route/page.tsx)

**What / why:** Third harvest slice. The rep route map here scaled latitude and longitude by independent spans, so a route was stretched to fill the box, its bearings were untrue, and a single pin or a purely vertical corridor divided by a zero span. google's projector uses one uniform scale, wraps the longitude delta to the short way round, and clamps the cosine at polar latitudes.

The page now calls `createRouteProjector` instead of its own maths; the pins, polyline and numbering are untouched. Eight tests cover the geometry directly: empty, single point, vertical corridor, bearing preservation, antimeridian, polar, plus the two validators.

Two of those tests failed on the first run and both were my assertions, not the code. The corridor test asserted exact containment while the extremes land on the padding edge and float error overshoots by four picometres, so it now allows an epsilon. The antimeridian test asserted that a crossing pair is close together in pixels, which is wrong: any two-point route fills the viewport. The real property is that a crossing pair is separated by the same angle, and so the same pixels, as an ordinary pair the same distance apart, and that is what it asserts now.

**Evidence:** branch docs/execution-map-reconciliation, local commit only; nothing pushed.

```
pnpm -C apps/web test            -> 3 files, 57 tests passed (49 before, 8 added)
pnpm typecheck                   -> no error lines
pnpm exec biome check --write <three files> -> 1 file reformatted
```

Not run: the browser suite. The page changed but this slice is exercised by unit tests over the projection; a browser run also needs a seeded stack, which is the e2e-stack job.

**Next / needs:** (1) Slices 4 to 6 remain: cachedRpc offline caching, low-stock indicators with migration 20261122030000, and the three browser specs. (2) cachedRpc cannot be dropped in as-is: google's `lib/rpc.ts` calls `supabaseBrowser(instance)`, while this repository has `supabaseBrowser()` and `supabaseFieldBrowser()`, so it needs a deliberate client-per-instance decision touching 39 call sites rather than a copy. (3) Low-stock brings a migration, so it needs the database suite, not only typecheck.