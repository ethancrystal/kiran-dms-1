# Supabase instances — the two projects Kiran DMS runs on

**Decided:** MJ, 2026-11-24 (chat): *"we will just use 2 supabases instance only and flag functions so it is easier for them to connect to correct instance"*, with the two URLs below.

This file is the single reference for the instance split. If another document, `.env.example`, a deployment record or code disagrees with it, this file wins and the other one is out of date.

## 1. The two instances

| | `field` | `kiran-dms` |
|---|---|---|
| Project ref | `mbtrgtacikkqfyffbgbb` | `nwxidylbfeciungrqdkm` |
| URL | `https://mbtrgtacikkqfyffbgbb.supabase.co` | `https://nwxidylbfeciungrqdkm.supabase.co` |
| Surfaces | rep PWA `/app/*` | office `/office/*`, salon portal `/salon/*`, invites `/invite/*`, public shop `/shop/*`, site root |
| Holds | field operations: planned routes, pinned stops, GPS visit logs, pin comments, order notes, device registration | central auth (Google, email one-time code, TOTP MFA), office and salon data, shop catalogue |
| Issues sessions | **no** | **yes — central** |
| URL variable | `NEXT_PUBLIC_FIELD_SUPABASE_URL` | `NEXT_PUBLIC_SUPABASE_URL` |
| Key variable | `NEXT_PUBLIC_FIELD_SUPABASE_ANON_KEY` | `NEXT_PUBLIC_SUPABASE_ANON_KEY` |

There is no third project, no "office" instance and no "unified" instance. `NEXT_PUBLIC_OFFICE_SUPABASE_*`, `NEXT_PUBLIC_APP_SURFACE` and the unified-app pair that earlier `.env.example` drafts carried are retired; see §6.

## 2. The routing rule

One rule, in code, in `apps/web/lib/supabase/instances.ts`:

| Request target | Instance |
|---|---|
| `/app`, `/app/...` | `field` |
| `/office`, `/office/...` | `kiran-dms` |
| `/salon`, `/salon/...` | `kiran-dms` |
| `/invite`, `/invite/...` | `kiran-dms` |
| `/shop`, `/shop/...` | `kiran-dms` |
| anything else (including `/`) | `kiran-dms` |

Path matching is per whole segment: `/apple` is **not** the field app, `/app` and `/app/route` are. An unrecognised path falls back to `kiran-dms`, the instance that holds auth — the restrictive default.

## 3. The flag functions

All in `apps/web/lib/supabase/instances.ts`. They are pure and env-driven, so a test or a local stack can exercise them without reaching a hosted project.

| Function | Answers |
|---|---|
| `flagInstanceTarget(surfaceOrPath)` | which instance owns this surface or path |
| `isFieldInstance(instance)` / `isKiranDmsInstance(instance)` | which instance is this |
| `resolveInstanceConfig(target)` | url, ref, anonKey, `configured`, `enabled`, `routable`, `source` for a surface or path |
| `resolveAuthConfig()` | where sessions are issued — always `kiran-dms` |
| `isLiveBackend()` | is any real pair configured |
| `instanceRef(instance)` / `defaultUrlFor(instance)` | the project ref and hosted default |
| `instanceSummary()` | both rows for a diagnostic screen, with no key material |

`resolveInstanceConfig().routable` is the only value a caller should use to decide whether a request may go to an instance: it is `configured && enabled`.

Clients in `apps/web/lib/supabase/browser.ts`:

- `supabaseBrowser()` — `kiran-dms`, the session-carrying client.
- `supabaseFieldBrowser()` — the `field` client. It never signs in and stores no session of its own; it attaches the kiran-dms access token to each request (`accessToken`), plus the `x-kiran-device` id.
- `supabaseBrowserFor(path)` — applies the routing rule and returns the right client.

The proxy (`apps/web/proxy.ts`) stamps every gated response with `x-kiran-instance: field|kiran-dms`, so the target of a route is observable from outside the process. Session refresh always runs against `kiran-dms`.

## 4. Environment contract

```dotenv
# Auth, office, salon portal, invites, shop
NEXT_PUBLIC_SUPABASE_URL=https://nwxidylbfeciungrqdkm.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<publishable key of nwxidylbfeciungrqdkm>

# Rep PWA
NEXT_PUBLIC_FIELD_SUPABASE_URL=https://mbtrgtacikkqfyffbgbb.supabase.co
NEXT_PUBLIC_FIELD_SUPABASE_ANON_KEY=<publishable key of mbtrgtacikkqfyffbgbb>

# Off by default: turns field routing on once §5 is satisfied
NEXT_PUBLIC_FIELD_INSTANCE_ENABLED=false
```

Rules:

- The hosted URLs are **defaults in code**, not secrets; a deployment may override them. Project refs and URLs are public identifiers.
- Only anon/publishable keys may appear in `NEXT_PUBLIC_*`. The service-role/secret key never reaches the browser (H-18); `pnpm service-role:scan` and `e2e/api-security.spec.ts` check this.
- A placeholder (`https://<PROJECT>.supabase.co`) is treated as *not configured*, never as a value: `isConfiguredUrl` rejects angle brackets, and the app then uses the fail-fast `.invalid` host instead of pretending to be connected.
- `NEXT_PUBLIC_FIELD_INSTANCE_ENABLED` is deliberately separate from the URL pair. Supplying field credentials does not, by itself, route traffic there.

## 5. What is verified, and what is not

Verified in the deployment copy (`kiran-dms-deploy`, branch `feat/two-instance-flags`, commits `a918d21` and `2988ed4`) on 2026-11-24. It is not ported into this repository yet; porting is step 1 of [the plan of record](../plans/in-progress/2026-11-24-two-instance-and-ubuntu-plan.md) section 3.

- The routing table, the resolution precedence and the field switch: `apps/web/lib/supabase/instances.test.ts`, 18 tests, `pnpm -C apps/web test`.
- The observable tag and the signed-out redirects on all four gated surfaces: `apps/web/e2e/supabase-instances.spec.ts`, `pnpm -C apps/web test:e2e`.
- Security headers and the instance tag on every surface: `apps/web/e2e/api-security.spec.ts`. Key hygiene is checked by `node scripts/service-role-scan.mjs --bundle apps/web/.next/static`, not duplicated in a test.

**Not verified, and the reason field routing is off by default:**

1. **The `field` project's schema.** No log entry proves that `mbtrgtacikkqfyffbgbb` carries the Kiran migrations (67 public tables, 283 `app` RPCs were counted on `nwxidylbfeciungrqdkm` on 2026-11-18). Confirming it means reading a hosted project, which needs MJ's approval (H-19).
2. **Token acceptance.** Cross-project bearer tokens only work when the `field` project trusts the `kiran-dms` signing keys — in Supabase terms, the two projects must share the JWT signing keys or `field` must be given the `kiran-dms` public keys. That is a hosted-project setting, MJ's to make, not something code can assert. Until it is set, a bridged call to `field` will be rejected as unauthenticated — which is a safe failure, and why nothing routes there by default.
3. **Migrations.** A migration file in this repository does not mean it is applied to either hosted project.

Flipping `NEXT_PUBLIC_FIELD_INSTANCE_ENABLED=true` is the last step, after 1 and 2 are confirmed and logged in a `DECISION`.

## 6. Retired settings

These were drafts or records of earlier, conflicting readings. They are not part of the contract and must not be reintroduced:

| Setting | Why retired |
|---|---|
| `NEXT_PUBLIC_OFFICE_SUPABASE_URL`, `NEXT_PUBLIC_OFFICE_SUPABASE_ANON_KEY` | Office is on `kiran-dms`; there is no office instance |
| `NEXT_PUBLIC_KIRAN_DMS_SUPABASE_URL`, `NEXT_PUBLIC_KIRAN_DMS_SUPABASE_ANON_KEY` | The core pair is `NEXT_PUBLIC_SUPABASE_URL` / `_ANON_KEY`; two names for one project invite drift |
| `NEXT_PUBLIC_APP_SURFACE` (`all` / `field` / `office` / `portal`) | Routing is by path now (see §2), not by a per-deployment surface switch |
| `NEXT_PUBLIC_FIELD_APP_URL`, `NEXT_PUBLIC_OFFICE_CONSOLE_URL`, `NEXT_PUBLIC_PORTAL_URL` | Separate Railway services per surface are not the plan; one app serves all routes |
| `NEXT_PUBLIC_USE_LIVE_BACKEND` | `isLiveBackend()` derives this from the configured pairs |

## 7. Change control

- Changing a ref, a URL or the routing table is a documentation change to this file **and** a code change to `instances.ts`, in the same pull request, with the tests updated.
- The refs stay out of log entries and issues only in the sense that no *key* is ever copied; refs and URLs are public identifiers.
- If a hosted project is replaced (new ref), every deployment's env pair must change with it; the code default is the canonical project, not a fallback for a forgotten variable.