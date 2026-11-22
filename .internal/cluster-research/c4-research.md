# C4 — Foundation F1+F2: generated DB types, typed RPC client, one error mapping

Researcher: read-only investigation, 2026-11-22 (PKT). Repo `C:\Users\moizjmj\K` at HEAD `921415b`
(= `origin/main` `0dad9f7` plus docs-only commits; `git diff origin/main --stat` shows 18 added docs files,
0 code files). No tracked file was modified. Probes ran in throwaway embedded Postgres instances.

Note on location: the brief asked for `.zwork/cluster/c4-research.md`; the host refuses writes under the reserved
top-level `.zwork/`, so this file lives at `derived/cluster/c4-research.md` (new directory, new file, nothing tracked
is edited).

Authoritative sources read: `docs/plans/in-progress/2026-11-05-frontend-structure.md` §3 (lines 36–49) and §7
(line 102); `docs/plans/will-be-implemented/2026-11-21-frontend-backend-alignment.md` §5 (C4 row, line 63);
`docs/ACTIVITY.md` §4, §5 (H-01…H-27), §6, §10; `docs/log/` newest five by mtime.

---

## 1. Verdict

**Feasible on this host with no Docker and no Supabase CLI, and cheaper than expected — but F2 is not a one-file
change.** A ~120-line Node script can boot `embedded-postgres`, apply all 56 migrations, introspect
`pg_catalog` and emit Supabase's canonical `Database` TypeScript in roughly 30 seconds cold and deterministically;
the embedded API already exposes a configured `pg.Client` (`getPgClient`) that the script can reuse. What makes
F2 large is the client surface, not the generator: **163 distinct `app.*` functions across 218 call sites in 61
files**, of which **111 call sites in 48 files pass an explicit result generic** (`rpc<Salon[]>(...)`) that a typed
signature invalidates. That sweep is mechanical and compiler-checked, but it is a 48-file diff in one slice and
needs MJ's scope confirmation (§12, B-C4-1).

Recommended shape, one option each:
- **Types:** generate Supabase's `Database` shape (not a bespoke one), so `createBrowserClient<Database>` also types
  all 77 `.from()` reads and 16 embedded selects for free.
- **Client:** keep one `rpc()` in `apps/web/lib/rpc.ts`, now generic over function name, with the only cast in the
  codebase at the supabase-js boundary; one error mapping module in `packages/shared`.
- **Validation:** dependency-free predicate combinators returning the generated `Args` type (no zod; none exists
  today anywhere in the repo).
- **Regeneration check:** a `--check` flag run as one extra step inside the existing `db-tests` CI job — no new
  job, no new required check, no ruleset change.

Verdict on the slice: **HIGH CONFIDENCE that it can be built; LOW CONFIDENCE it fits one reviewable PR without
splitting.** Recommend splitting into C4a (types + generator + check, no call-site churn) and C4b (typed client +
48-file sweep + error mapping + validation). See §11.

---

## 2. Evidence log (commands actually run, real results)

| # | What | Command / method | Result |
|---|---|---|---|
| E1 | Baseline drift | `git diff origin/main --stat` | 18 files, 2290 insertions, all under `docs/`, `derived/`, `.internal/`, `plan/`; no `apps/`, `packages/`, `scripts/`, `supabase/` change. Code == `origin/main`. |
| E2 | Migrations | `Get-ChildItem supabase/migrations -Filter *.sql` | 56 files; first `20261024…`, last `20261121130000_catalogue_availability.sql`. |
| E3 | Embedded boot | inline node: `new EmbeddedPostgres({...})`, `initialise()`, `start()`, `createDatabase("kiran_gen")`, `getPgClient("kiran_gen","127.0.0.1")` | Boot (incl. `initdb`) **21.7 s**; `getPgClient` returns a usable `pg.Client`. Total boot + 56 migrations + queries: **25–27 s** per run, three runs. |
| E4 | Migrations on plain PG 17 | same script, shim if `auth.jwt()` missing, then all files in name order | **56 of 56 applied**, no error; the shim creates nothing in `public`. |
| E5 | Catalogue shape | `pg_class`/`pg_namespace` by `relkind` | `public`: 71 tables, 0 views, 0 matviews, 4 sequences; `control`: 6 tables, 0 views; **no views anywhere**. |
| E6 | Functions | `pg_proc` where `nspname='app'` | **308** functions (`proretset`: 87). Plan §2 says 309 — see §12. Return types: `record` 86, `jsonb` 40, `void` 21, `bool` 19, `text` 17, `int8` 10, `int4` 8, composite row types ~60, `numeric` 1, `uuid` 7, `date` 2, `timestamptz` 1, `int2` 1. |
| E7 | Arg naming | `unnest(proargnames)`, `left(arg,2) <> 'p_'` | **0** unnamed-arg functions. Only 2 IN args lack the `p_` prefix, both internal: `app.invitation_state(i)`, `app.blank_to_null(p)`. Every client-called function uses `p_*`. |
| E8 | Overloads | `group by proname having count(*)>1` | **none** — RPC names are unambiguous. |
| E9 | Defaults | `pronargdefaults` | 55 functions have ≥1 default (26×1, 20×2, 8×3, 5×4, 1×5, 1×8). All trailing, as Postgres requires. |
| E10 | Grants | `has_function_privilege('authenticated', oid, 'EXECUTE')` | **199** of 308 granted to `authenticated`, **2** to `anon`. The other 109 are internal helpers (`assert_*`, `parse_*`, `card_*`, …). |
| E11 | Called surface vs grants | regex over `apps/web/**/*.{ts,tsx}` then compare | **163 distinct** functions called, **218** call sites, **61** files. All 163 exist; **all 163 are granted to `authenticated`**; 0 called as `anon`. |
| E12 | Table reads | regex `\.from\("([a-z_]+)"\)` | **77** sites over **28** tables (top: `user_profile` 13, `salon` 10, `sku` 8, `area` 5). |
| E13 | Embedded selects | regex `.select("…")` containing `(` | **16** sites across 11 files (`rep:rep_id(status)`, `product:product_id(name, image_path)`, nested `area:area_id(...)`). **FK relationships must be generated**, or these break the build. |
| E14 | Explicit generics | regex `rpc<…>(` | **111** call sites in **48** files; 107 infer; **60** calls pass no args. |
| E15 | Pages | file walk for `page.tsx` | **54**: office 30, app 18, salon 4, invite 1, root 1. |
| E16 | Error codes in the DB | `Select-String "ERRCODE"` over all migrations, grouped | `22023` dominant (~350+), `23505` (~95, `client_id already used…`), `42501` (~60), `55000` (~50), **`23514` ~30 times** (not in the plan's list of four). |
| E17 | Client error objects | `apps/web/lib/outbox/classify.ts` comment + `index.ts:144` | "supabase-js gives the SQLSTATE in `code` and the HTTP status in `status`" — already relied on in production code, and `SendFailure` carries `code`. |
| E18 | Validator deps | grep `package.json` × 3 for zod/valibot/yup/superstruct/arktype | **none**. |
| E19 | Enums / domains / composites | `pg_type` | **38** enums, all in `public` (enum-typed columns: 54). **0 domains**. **0 standalone composite types in `app`**; composite returns are table row types in `public`/`control`. |
| E20 | Column flags (public+control) | `pg_attribute` | 756 columns; 4 identity, 1 generated, 196 with default, 193 nullable, **12 `jsonb`** columns. |
| E21 | `numeric` columns | grep migrations | `lat/lng numeric(9,6)`, `size_value numeric(10,3)`, `pct_of_total numeric`, `return_pct numeric` — **no money in `numeric`** (money is `bigint` paisa). |
| E22 | Lockfile importers | `pnpm-lock.yaml` | `importers:` has `.`, `apps/web`, `packages/import` — adding a package adds a fourth importer block. |
| E23 | Seed / shim DDL | grep `supabase/seed.sql`, read `supabase/tests/shim/supabase-shim.sql` (70 lines) | Seed: **no DDL** (data only). Shim: roles, `extensions`/`auth` schemas, `auth.users`/`auth.sessions`, `auth.uid()`/`auth.jwt()` — **no `public` object**. Local and CI schemas therefore agree on `public`/`app`/`control`. |
| E24 | Next guidance | [nextjs.org transpilePackages](https://nextjs.org/docs/app/api-reference/config/next-config-js/transpilePackages) | "Turbopack transpiles workspace packages (npm, pnpm, or Yarn workspaces) in your monorepo automatically under both routers." `transpilePackages` is **not** required for a pnpm workspace package. |
| E25 | Embedded API | `node_modules/embedded-postgres/dist/index.d.ts`, `index.js:245` | Methods: `initialise`, `start`, `stop`, `createDatabase`, `dropDatabase`, **`getPgClient(database = 'postgres', host = 'localhost'): pg.Client`**. **No** connection-string getter — the caller composes the URL, exactly as `global-setup.ts:43` does. |

---

## 3. Question 1 — type generation on this host

### 3.1 The cheapest deterministic path

A single Node ESM script at `scripts/generate-shared-types.mjs`, run by the root package (which already has `pg`
and `embedded-postgres` as devDependencies — a workspace package could not import them under pnpm isolation):

1. If `KIRAN_TEST_DATABASE_URL` is set → connect to it and **do not** apply migrations (the caller already did; this
   is the convention `supabase/tests/setup/global-setup.ts:17–20` documents).
2. Else → `mkdtemp`, random port in a private range, `initialise()`, `start()`, `createDatabase("kiran_types")`,
   `getPgClient("kiran_types", "127.0.0.1")`. Reuse the exact options `global-setup.ts:30–41` uses
   (`user: postgres`, `password: postgres`, `persistent: false`,
   `initdbFlags: ["--encoding=UTF8","--locale=C","--auth=scram-sha-256"]`, silent log/error hooks).
3. Apply `supabase/tests/shim/supabase-shim.sql` only if `to_regprocedure('auth.jwt()') is null`.
4. Apply every `supabase/migrations/*.sql` in **file-name order** (byte sort), one `client.query` per file, stop on
   the first error and print the file name (the harness does the same at `global-setup.ts:56–64`).
5. Read the catalogue (§3.2), render, write `packages/shared/src/db.generated.ts`, or with `--check` compare and
   exit 1.
6. `client.end()`, `server.stop()`, `rmSync(dir)` in a `finally`.

Measured cost: 25–27 s end to end (E3/E4). No Docker, no CLI, no network. Deterministic because the Postgres 17
binaries are pinned by the lockfile (`embedded-postgres@17.9.0-beta.17`) and `supabase/config.toml` pins
`db.major_version = 17`, so local and CI agree on catalogue semantics.

**Why not the alternatives:** the Supabase CLI is absent and Docker is unavailable, so `supabase gen types` is out.
PostgREST's `/` OpenAPI document needs a running stack (also Docker). Parsing migration SQL with regex would be a
second, weaker parser that silently misses grants and types — rejected.

### 3.2 Exact catalogues and columns

**Tables and views** (one row per column, ordered):

```sql
select n.nspname            as schema,
       c.relname            as name,
       c.relkind            as kind,          -- r=table, p=partitioned, v=view, m=matview
       a.attname,
       a.attnum,
       a.attnotnull,
       a.atthasdef,
       a.attidentity,                          -- '' | 'a' | 'd'
       a.attgenerated,                         -- '' | 's'
       a.attndims,
       t.typname            as type_name,
       tn.nspname           as type_schema,
       t.typtype            as type_kind,      -- b base, e enum, c composite, d domain
       format_type(a.atttypid, a.atttypmod) as sql_type
from pg_class c
join pg_namespace n  on n.oid = c.relnamespace
join pg_attribute a  on a.attrelid = c.oid
join pg_type t       on t.oid = a.atttypid
join pg_namespace tn on tn.oid = t.typnamespace
where n.nspname in ('public','control')
  and c.relkind in ('r','p','v','m')
  and a.attnum > 0 and not a.attisdropped
order by 1, 2, a.attnum;
```

**Enums** (`order by enumsortorder` is what makes the output stable and matches the DB's own ordering):

```sql
select n.nspname, t.typname, e.enumlabel
from pg_type t
join pg_namespace n on n.oid = t.typnamespace
join pg_enum e      on e.enumtypid = t.oid
where n.nspname in ('public','control') and t.typtype = 'e'
order by 1, 2, e.enumsortorder;
```

**Foreign keys** (needed because of E13 — 16 embedded selects):

```sql
select con.conname,
       sn.nspname as source_schema, sc.relname as source_table,
       tn.nspname as target_schema, tc.relname as target_table,
       (select array_agg(a.attname order by k.ord)
          from unnest(con.conkey) with ordinality k(attnum, ord)
          join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum) as columns,
       (select array_agg(a.attname order by k.ord)
          from unnest(con.confkey) with ordinality k(attnum, ord)
          join pg_attribute a on a.attrelid = con.confrelid and a.attnum = k.attnum) as ref_columns,
       exists (select 1 from pg_constraint u
                where u.contype in ('u','p') and u.conrelid = con.conrelid
                  and u.conkey = con.conkey) as is_one_to_one
from pg_constraint con
join pg_class sc     on sc.oid = con.conrelid
join pg_namespace sn on sn.oid = sc.relnamespace
join pg_class tc     on tc.oid = con.confrelid
join pg_namespace tn on tn.oid = tc.relnamespace
where con.contype = 'f' and sn.nspname in ('public','control')
order by 1, 2, 3;
```

**Function signatures:**

```sql
select p.proname,
       p.oid,
       p.proretset,
       p.pronargs,
       p.pronargdefaults,
       p.prokind,          -- f normal, p procedure, a aggregate, w window
       p.prosecdef,
       p.proargnames,      -- text[]; NULL when the function has no named args
       p.proargmodes,      -- "char"[]; NULL when all args are IN
       p.proallargtypes,   -- oid[]; NULL unless OUT/TABLE args exist
       p.proargtypes,      -- oidvector; the IN args when proallargtypes is NULL
       p.prorettype,
       rt.typname as ret_type, rn.nspname as ret_schema, rt.typtype as ret_kind,
       pg_get_function_arguments(p.oid) as args_text,
       pg_get_function_result(p.oid)    as result_text,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as granted_authenticated,
       has_function_privilege('anon',          p.oid, 'EXECUTE') as granted_anon
from pg_proc p
join pg_namespace n  on n.oid = p.pronamespace
join pg_type rt      on rt.oid = p.prorettype
join pg_namespace rn on rn.oid = rt.typnamespace
where n.nspname = 'app'
order by p.proname;
```

Then per function:

- **Argument list** = `proallargtypes` if not null, else `proargtypes::oid[]`; names from `proargnames` at the same
  ordinal. Modes from `proargmodes` (`i` in, `o` out, `b` inout, `v` variadic, `t` table).
- **Args type** = the `i`/`b`/`v` entries, in order. Optional (`?`) when the argument's ordinal is in the last
  `pronargdefaults` positions. A function with no IN args yields `Record<string, never>`.
- **Returns** = if any mode is `t` or `o` → an object of those columns; else map `prorettype`. Prefix `[]` when
  `proretset`. `proretset` is true for every `RETURNS TABLE` (86 functions), which is why `my_salons` already reads
  as `Salon[]` in the hand-written code.
- **Callable set** = functions with `granted_authenticated` (199). Emit the client's `RpcName` union from this set;
  emit the full 308 under `Database["app"]["Functions"]` so the gap between "exists" and "callable" stays visible.

Every one of these columns was exercised in the probes (E5–E10, E19–E20); `pg_get_function_arguments` /
`pg_get_function_result` output is what §3.4 quotes.

### 3.3 Emitted shape

Supabase's canonical shape, so the client generic works without adaptation:

```ts
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: { salon: { Row: {...}; Insert: {...}; Update: {...}; Relationships: [...] } };
    Views: {};
    Functions: {};
    Enums: { salon_type: "…" };
    CompositeTypes: {};
  };
  control: { ... };
  app: {
    Tables: {};
    Views: {};
    Functions: { create_salon: { Args: {...}; Returns: {...} }; ... };
    Enums: {};
    CompositeTypes: {};
  };
};
```

`Insert`: omit `attidentity <> ''` and `attgenerated <> ''`; make `?` everything with `atthasdef` or
`attnotnull = false`. `Update`: every column `?`, same omissions. `Relationships`: from the FK query —
`foreignKeyName`, `columns`, `isOneToOne`, `referencedRelation`, `referencedColumns`.

### 3.4 What cannot be typed faithfully — must stay `unknown`

1. **`jsonb` returns (40 functions).** `my_session`, `salon_me`, `salon_my_account`, `invoice_document`,
   `receipt_document`, `salon_invoice_document`, `my_commission`, `office_commission`, `commission_statement`,
   `delivery_ack_text`, `invitation_preview`, `redeem_invitation`, `salon_apply`, `office_receive_stock`, … The
   document shapes are stable in practice but the database does not declare them. **Emit `unknown`.** The
   hand-written `apps/web/lib/documents.ts`, `commission.ts`, `investors.ts` types are the narrowing step; keep them.
   This is the biggest hole in F1: 40 of 308 functions, including the most valuable pages.
2. **`jsonb` arguments (30 functions, incl. `p_lines`, `p_stops`, `p_body`).** Emit `unknown` so a caller cannot
   believe an array shape it invented. Validation (§5) is where a shape is asserted.
3. **`jsonb` columns (12).** `invoice_snapshot.document`, `stock_issue.lines`, `delivery_submission.lines`,
   `rep_day.bag_lines`, `app_config.value`, … → `unknown` in `Row`, so pages that read them must narrow.
4. **View column nullability.** Postgres records no `NOT NULL` for view columns; mark every view column nullable if a
   view ever appears. Today there are none (E5).
5. **`record` without `t`/`o` modes.** Would be untypable; today **none** exist (all 86 `record` returns carry named
   OUT columns).
6. **`numeric` → `number`.** Faithful for the four numeric columns (lat/lng/percent/size); a value above 2^53 would
   silently lose precision. No money column is `numeric` (E21), so the risk is display-only. Say so in the generated
   header.
7. **`int8` → `number`.** PostgREST emits JSON numbers; money max is 99,999,999,999 paisa, far below 2^53.

### 3.5 Does the embedded API expose a connection string or client?

`getPgClient(database, host)` returns a fully configured `pg.Client` (E25) — the generator can reuse it and needs no
URL at all. There is **no** `getConnectionUri`. If a URL is wanted, compose it the way `global-setup.ts:43` does:
`postgresql://postgres:postgres@127.0.0.1:${port}/kiran_types`.

---

## 4. Question 2 — what the client actually calls

Measured (E11–E15), not estimated:

- **163 distinct `app.*` functions**, 218 call sites, 61 files, 54 pages (office 30, app 18, salon 4, invite 1, root 1).
- **77 `.from()` reads over 28 tables**, 16 of them embedded-resource selects.
- **111 explicit result generics in 48 files** — the migration cost of a typed signature.
- **0 pages branch on an error code today**, except `apps/web/lib/outbox/classify.ts` (transport classification) and
  one investors page that inspects `code` for a duplicate.

`apps/web/lib/rpc.ts` is 34 lines: `messageOf` at :14 returns `error.message`; `rpc<T = unknown>(fn: string,
args: Record<string, unknown>)` at :20 throws `new Error(messageOf(error))` at :22; `rows<T>` at :27. **The SQLSTATE
is discarded at :22** — the `code` is on the error object but the thrown `Error` keeps only the text. That is the
concrete gap F2 closes.

The "per-domain wrappers" are **row-shape declarations, not function wrappers** (`approvals.ts`, `commission.ts`,
`documents.ts`, `investors.ts`, `overview.ts`, `salons.ts`). Only `salons.ts` wraps two calls (`salonPage`,
`findSalon`). So F1 replaces the *types* in these files, not their call structure — a smaller change than the plan
implies.

### Highest-value domains to type first

Ranked by (called functions × pages × money/stock risk):

1. **Money** — `office_record_payment`, `rep_record_payment`, `office_reverse_payment`, `salon_balance`,
   `salon_installments`, `office_receivables_ageing`, `office_cash_position`, handovers (≈15 functions, ~8 pages).
   Mostly `jsonb`/`record` returns, so the win is typed *arguments* (`p_amount_paisa: number` not `unknown`).
2. **Orders and deliveries** — `office_create_order`, `rep_create_card`, `rep_submit_delivery`,
   `office_approve_delivery`, `office_deliver`, `cancel_order`, `recheck_order` (≈20 functions, 12 pages).
   `p_lines: unknown` stays the honest type; everything around it tightens.
3. **Salons** — `create_salon` (13 args, 5 required, 2 enums), `update_salon`, `my_salons`, `my_salon`,
   `office_decide_salon`, notes, visits (≈20 functions, 10 pages). Best first *validation* target.
4. **Stock** — `stock_on_hand`, `warehouse_availability`, `low_stock`, issues, counts, adjustments (≈25 functions).
5. Commission, investors, routes, storefront, team — smaller and later.

Typing order inside the slice: generate everything (it is free), then move the money/orders/salons wrappers to the
typed client as the proof, and let the compiler flag the rest.

---

## 5. Question 3 — validation

**Recommendation: one dependency-free validator module in `packages/shared/src/validation/`, typed by the generated
`Args`. No zod.** (No validator library is present today — E18.)

Why one approach and why this one:
- The database is the control (H-08, H-16). A client schema exists only to stop an obviously wrong request before a
  round trip and to name the problem in the user's terms. A runtime schema library adds a second authority that can
  disagree with the function body.
- zod would add a runtime dependency to the client bundle and a second type system beside the generated one.
- Predicates return the **generated** `Args` type, so a migration that changes an argument breaks the validator at
  compile time — that coupling is the real value.

Feasibility under TS strict + Biome: trivial. ~50 lines of combinators (`text(min,max)`, `uuid`, `oneOf(values)`,
`paisa(min,max)`, `isoDate`, `optional`, `object`) returning
`{ ok: true; value: T } | { ok: false; problem: string }`. No `any`, no classes, no `enum`; Biome-clean by
construction. The wording mirrors the database's own style ("a note has at most 2000 characters").

Shapes that deserve a schema now (signatures verified in the E6 probe):

| Shape | Function | Required inputs | Notes |
|---|---|---|---|
| New salon | `app.create_salon` | `p_id` uuid, `p_name` text, `p_type salon_type` (10 values), `p_area_id` uuid, `p_source salon_source` (6 values) | 8 optional args. `create-salon-blanks.test.ts` exists, so the DB may accept a blank name — **read that test before enforcing 2–120 client-side** |
| Visit | `app.log_visit` | `p_client_id`, `p_salon_id`, `p_outcome visit_outcome` (8), `p_lat`, `p_lng` | both coordinates required (GPS rule); `p_notes` optional |
| Salon note | `app.add_salon_note` | `p_client_id`, `p_salon_id`, `p_body` | two different limits appear in the migrations ("a note is at most 300", "at most 2000") — **read the function body, do not guess** |
| Order note / card | `app.rep_create_card` / `rep_edit_card` | `p_client_id`, `p_salon_id`, `p_body` 1–2000 | there is **no** `app.office_add_order_note`; the shape is the card body |
| Payment | `app.office_record_payment` / `rep_record_payment` | `p_client_id`, `p_salon_id`, `p_amount_paisa` > 0, bank name + reference for `bank_transfer` | method is an enum; the cash/bank rule stays in the function |
| Delivery submission | `app.rep_submit_delivery` | `p_client_id`, `p_order_id`, `p_received_by_name`, `p_lat`, `p_lng` | `p_lines` jsonb → validate the array shape here |

---

## 6. Question 4 — test and CI plan

### Deterministic regeneration check

- `pnpm gen:types` → writes `packages/shared/src/db.generated.ts`.
- `pnpm gen:types:check` → renders in memory, byte-compares with the committed file, prints the first differing line
  and exits 1. No timestamp, no PG version, no commit SHA in the header (all three would churn on rebase).
- **Runs in the existing `db-tests` job**, one step after `pnpm db:test`, with the job's existing
  `KIRAN_TEST_DATABASE_URL`. No new job. No new required check. No ruleset change (ACTIVITY §10: agents never change
  a ruleset; §11: an existing workflow does not make a check required).
- Local default = embedded Postgres, so the same command works with no stack.

### Unit tests

**Runner: vitest**, not `node --test`. Reasons: `vitest` is already a root devDependency, `packages/import` already
runs `"test": "vitest run"`, and the root `typecheck` job already runs `pnpm -r --if-present test`, so a `test` script
in `packages/shared` is wired into CI with **zero workflow change**. `node --test` would be a second idiom needing
its own step.

Tests needed (all in `packages/shared/test/`, no database):

1. `errors.test.ts` — the mapping table: `42501` → denied, `22023` → invalid, `55000` → state, `23505` → duplicate,
   `23514` → invalid (recommended addition), `P0001`/`PGRST301`/absent code → unknown; the message is **always** the
   database text, never replaced; `hint`/`details` preserved.
2. `validation.test.ts` — each shape: accepts a good payload (returns the generated type), rejects a bad uuid, an
   over-long note, a non-integer paisa, a missing required field; no throw, only `{ok:false}`.
3. `render.test.ts` — feed a small fixture catalogue (`fixtures/catalog.json`) covering a table with identity and
   default columns, an enum column, a `RETURNS TABLE` function with a default arg, a `jsonb` return, a `void`
   function, a composite return, an FK to another table → assert the exact emitted TypeScript string. This is the
   generator's real unit test; the DB check proves it against reality.
4. Determinism is proven by `--check`, not by a unit test that renders a fixture twice.

Not needed: a browser test (C4 has no UI), a Playwright spec, an RLS test (no migration).

### Existing checks the slice must still pass

`pnpm typecheck`, `pnpm lint`, `pnpm -C apps/web build`, `node scripts/activity-log-check.mjs origin/main`,
`node scripts/agent-preflight.mjs`.

---

## 7. Question 5 — risks and the exact config changes

### R1 — Lockfile (certain)

`pnpm-lock.yaml` lists an importer for every workspace package (E22: `.`, `apps/web`, `packages/import`). Adding
`packages/shared` adds a fourth, even with zero dependencies. CI runs `pnpm install --frozen-lockfile`, which fails
on a lockfile that does not match. **Mitigation:** run `pnpm install` locally after creating the package, commit
`pnpm-lock.yaml` in the same commit, then verify `pnpm install --frozen-lockfile` succeeds in the worktree.

### R2 — `pnpm-workspace.yaml` (no change needed)

It already has `packages/*` (verified). Creating `packages/shared` needs **no** edit. Do not add a second glob.

### R3 — Biome (needs one override)

`biome.jsonc` `files.includes` already covers `packages/**`, so the new package is linted automatically. The
generated file must not be reformatted (it would fight the generator and fail `biome ci`). Add one override,
following the existing legacy-override pattern:

```jsonc
{
  "includes": ["packages/shared/src/db.generated.ts"],
  "formatter": { "enabled": false },
  "linter": { "enabled": false },
  "assist": { "actions": { "source": { "organizeImports": "off" } } }
}
```

Keep everything else in the package fully checked. The CLI script under `scripts/` is covered by the existing
`scripts/**` include.

### R4 — Next transpilation (no change needed; verify once)

Per E24, Turbopack transpiles pnpm workspace packages automatically under both routers, and the App Router does the
same under webpack. `apps/web/next.config.ts` needs **no** `transpilePackages`. The build is plain `next build`
(Next 16.4.6 → Turbopack default). **Action:** run `pnpm -C apps/web build`; add
`transpilePackages: ["@kiran/shared"]` **only** if it fails, and record the reason in the log (H-23).

### R5 — The typed signature breaks 111 call sites (the real cost)

`rpc<Salon[]>("my_salons", {...})` cannot coexist with `rpc<K extends RpcName>(fn: K, args: ArgsOf<K>)`. 48 files
must drop the type argument. Two further details:

- 60 calls pass no arguments. Use a rest tuple so they still compile:
  `(...args: ArgsOf<K> extends Record<string, never> ? [] : [args: ArgsOf<K>])`.
- Some calls pass `p_lines: LineInput[]` into a `jsonb` arg typed `unknown` — `unknown` accepts anything, so those
  compile unchanged; reads that need a shape must narrow.

**This is the item that needs MJ** (B-C4-1): accept a 48-file mechanical diff in one PR, or split.

### R6 — `createBrowserClient<Database>` (small but load-bearing)

`apps/web/lib/supabase/browser.ts:22` stores `ReturnType<typeof createBrowserClient>`; with a generic that becomes
`any`-shaped. Change to:

```ts
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@kiran/shared";
let client: SupabaseClient<Database> | undefined;
// :37
client = createBrowserClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, { ... });
```

Then 77 `.from()` reads and 16 embedded selects are typed, which is why `Relationships` must be generated (E13).
If `Database` is malformed, supabase-js silently degrades to `any` — the fixture test in §6 is the guard.

### R7 — `apps/web` imports a package that ships TypeScript

`packages/shared/package.json` must set `"exports": { ".": "./src/index.ts" }` and `"types": "./src/index.ts"` with
`"type": "module"`. The web tsconfig (`moduleResolution: "bundler"`, `skipLibCheck: true`) resolves it through the
pnpm symlink without a `paths` entry. Do **not** add a build step: `packages/import` already ships TS source and is
the working precedent.

### R8 — Money/precision honesty

`numeric` → `number` and `int8` → `number` are PostgREST-faithful but not arbitrary-precision. No money column is
affected (E21). Record the limitation in the generated header and in the log entry (H-25: docs and code must not
diverge silently).

### R9 — Scope creep

The generated `Database` is not a security boundary and must not be presented as one. Types do not enforce RLS; the
plan's rule 1 stands. Say so in the module comment, or a future reader will treat a typed call as authorised.

---

## 8. File map

### Add

| Path | What |
|---|---|
| `packages/shared/package.json` | `@kiran/shared`, private, `type: module`, exports `.` / `./validation` / `./errors`, scripts `typecheck`, `test`; dependency `"@kiran/shared"` is **not** self-referential — `apps/web/package.json` gets `"@kiran/shared": "workspace:*"` |
| `packages/shared/tsconfig.json` | `target ES2023`, `module NodeNext`, `moduleResolution NodeNext`, `strict`, `noEmit`, `verbatimModuleSyntax`, `erasableSyntaxOnly`, `skipLibCheck`; `include: ["src","test"]` (mirror `packages/import/tsconfig.json`) |
| `packages/shared/src/db.generated.ts` | generator output; header says "generated, do not edit" |
| `packages/shared/src/index.ts` | re-export `Database`, `RpcName`, `ArgsOf`, `ReturnsOf`, `Json` |
| `packages/shared/src/errors.ts` | SQLSTATE constants, `RpcErrorKind`, `kindOfCode`, `rpcErrorFromPostgrest` (pure, no supabase import) |
| `packages/shared/src/validation/checks.ts` | combinators |
| `packages/shared/src/validation/index.ts` | the six shapes + `parse*` functions |
| `packages/shared/vitest.config.ts` | `include: ["test/**/*.test.ts"]` |
| `packages/shared/scripts/render-types.mjs` | pure `(catalog) => string`; no imports, no deps (so tests and the root CLI can both use it) |
| `packages/shared/test/{errors,validation,render}.test.ts` | §6 |
| `packages/shared/test/fixtures/catalog.json` | fixture covering §6.3 |
| `scripts/generate-shared-types.mjs` | CLI: boot/connect → introspect → render → write or `--check` |

### Change

| Path | Change |
|---|---|
| `package.json` (root) | scripts `gen:types`, `gen:types:check` → `node scripts/generate-shared-types.mjs [--check]` |
| `apps/web/package.json` | dependency `"@kiran/shared": "workspace:*"` |
| `apps/web/lib/rpc.ts` | typed `rpc<K>`; `RpcError` carrying `code`/`kind`/`message`; keep `messageOf` for `rows()` |
| `apps/web/lib/supabase/browser.ts` | `SupabaseClient<Database>` at :22, `createBrowserClient<Database>` at :37 |
| `apps/web/lib/{approvals,commission,documents,investors,overview,salons}.ts` | row types become `Database["public"]["Tables"][…]["Row"]` aliases |
| `apps/web/lib/outbox/classify.ts` | import the SQLSTATE constants from `@kiran/shared` instead of the local `PERMISSION_DENIED` at :15 (one list, not two) |
| `apps/web` pages (48 files) | drop the explicit `rpc<T>` type argument |
| `biome.jsonc` | generated-file override (§R3) |
| `.github/workflows/ci.yml` | one step in `db-tests`: `pnpm gen:types:check` |
| `docs/ACTIVITY.md` §12 | board row P1-48 |
| `docs/log/2026-11-22-<branch>.md` | TASK entry |
| `docs/plans/in-progress/2026-11-05-frontend-structure.md` §3 | F1/F2 state cells; add `23514` to the code list (H-25) |

**Not** changed: `pnpm-workspace.yaml`, `apps/web/next.config.ts` (unless R4 forces it).

---

## 9. Generator algorithm (pseudo-code, exact)

```
main(argv):
  check = argv includes "--check"
  url = process.env.KIRAN_TEST_DATABASE_URL
  if url:            client = new pg.Client({connectionString: url}); connect
  else:              server = new EmbeddedPostgres(opts from global-setup.ts:30)
                     initialise/start/createDatabase("kiran_types")
                     client = server.getPgClient("kiran_types", "127.0.0.1"); connect
                     if to_regprocedure('auth.jwt()') is null: apply shim
                     for f of sort(readdir(migrations)): client.query(read(f))
  catalog = { tables: query1, enums: query2, fks: query3, functions: query4 }
  text = render(catalog)              // pure, from packages/shared/scripts
  if check: diff(text, read(dest)); exit(diff ? 1 : 0)
  else: write(dest, text)
  finally: end/stop/rm
```

`render()` rules for determinism: schemas in fixed order `public, control, app`; objects alphabetical; columns by
`attnum`; enum values by `enumsortorder`; functions alphabetical; object keys in a fixed literal order; two-space
indent, double quotes, semicolons, no trailing spaces, `\n` endings — i.e. what Biome would produce, so the file is
readable even though the formatter is off. Never emit the current date, the PG version, or a commit SHA.

---

## 10. Acceptance checklist (ACTIVITY §6, adapted — no migration in this slice)

Tick honestly in the log entry; mark n/a rows n/a.

- [ ] `pnpm gen:types` on a clean checkout produces `db.generated.ts` with **zero** diff to the committed file
      (`git diff --stat` empty afterwards).
- [ ] `pnpm gen:types:check` exits 0 on the committed tree and **1** after a deliberate one-word edit to a migration
      (proves it detects drift, not just that it runs).
- [ ] A fresh embedded run applies 56/56 migrations; the script prints the count.
- [ ] Generated `Database` compiles under `pnpm typecheck`; `packages/shared` has a `typecheck` script so the root
      `-r` sweep covers it.
- [ ] `apps/web` builds with `createBrowserClient<Database>` and **no** `transpilePackages` (or the failure and the
      addendum are recorded).
- [ ] All 163 called functions type-check without a single `as never`/`as any` outside `lib/rpc.ts`.
- [ ] `lib/rpc.ts` contains exactly **one** cast, at the supabase-js boundary, with a comment saying why.
- [ ] The four (plus `23514`) SQLSTATEs map to a `kind`, and the thrown error's `message` is byte-identical to the
      database's text in a test.
- [ ] `outbox/classify.ts` imports the constants; no second list of SQLSTATEs exists (`grep -c '"42501"'` ≤ 1).
- [ ] The six validation shapes have tests for accept and reject; no `throw`; no dependency added.
- [ ] `pnpm lint`, `pnpm -C apps/web build`, `activity-log-check`, `agent-preflight` all pass; numbers recorded.
- [ ] Board row P1-48 added with the real status word; log TASK entry has commands, results, commit SHA, and says
      plainly what was **not** run (the office-browser job cannot run locally — no Docker).
- [ ] No supplier/cost/real personal data anywhere (H-01…H-05); the generated file contains schema names only.
- [ ] The plan §3 F1/F2 cells and the `23514` addition are updated in the same PR (H-25), with a `DEVIATION` line for
      the `jsonb` `unknown` limitation.

**Status word this slice can honestly reach on its own:** `IMPLEMENTED — NOT VERIFIED` until an independent check
and the pushed-head CI run exist (the office-browser gate is red on `main`; see §12).

---

## 11. What I would cut, and in what order

If C4 stays one PR, the diff is ~48 call-site files + 12 new files. That is reviewable but only just, and the 48
mechanical edits hide the three files that matter. Recommended split:

- **C4a — types and generator (low risk, no client change).** `packages/shared` with `db.generated.ts`, the CLI,
  `--check`, the fixture test, the Biome override, the CI step. `apps/web` untouched except an unused type import.
  This alone ends "pages hand-type their rows" and is independently verifiable.
- **C4b — typed client, one error mapping, validation.** `lib/rpc.ts`, `browser.ts`, the 48-file sweep, `errors.ts`,
  validation, their tests.

If MJ prefers one PR, keep the two commit ranges separate inside it so the sweep is reviewable as its own diff.

---

## 12. Blockers and open items

| ID | Item | Why it blocks | Ask |
|---|---|---|---|
| **B-C4-1** | F2 as specified (typed args + results on `lib/rpc.ts`) invalidates **111 explicit generics in 48 files**. | The slice was described as "typed RPC client over `lib/rpc.ts`", which reads like one file. It is a 48-file mechanical migration. | MJ: one PR with a 48-file sweep, or the C4a/C4b split in §11. Default if no answer: the split (reversible, smaller review). |
| **B-C4-2** | The plan's ordering says "F8 first, then F1 and F2". F8's **wait-for-loaded helper** does not exist as a shared helper (`apps/web/e2e-stack/` has 5 specs with ad-hoc `waitForURL`/`waitFor`; `scripts/e2e-stack-seed.mjs` exists). | Not on C4's critical path (C4 has no browser test), but the ordering precondition is not fully met. | Proceed with C4; do **not** mark F8 complete. Log the gap in the C4 entry so the next slice picks it up. No MJ decision needed. |
| **B-C4-3** | `23514` (check violation) is raised ~30 times and is **absent** from F2's four-code list; `P0001` may also surface from a bare `RAISE`. | A mapping that ignores `23514` will classify a real validation refusal as "unknown". | Recommend adding `23514` and keeping an `unknown` bucket that still shows the text. Plan §3 edited in the same PR (H-25). No MJ decision needed; flag in the log. |
| **B-C4-4** | Plan §2 and the alignment plan count **309** `app.*` functions; the catalogue has **308**. | A count mismatch invites a "we dropped a function" scare in review. | Record the measured 308 with the query in the log. Informational. |
| **Open** | Which hand-written types survive: `documents.ts`, `commission.ts`, `investors.ts` describe `jsonb` documents that will be `unknown`. | Decides whether F6/F1 collide. | Keep them in `apps/web` for C4; move them into `packages/shared/src/documents/` only when F6's server-side PDF forces a shared consumer. |
| **Gate** | `main`'s `office browser tests` check is red since the #118 merge; PR 136 is green and awaits MJ. | Any PR from this slice inherits the red check and cannot merge. | Not this slice's problem; record it as the merge gate in the log (never merge, never touch branch protection). |

---

## 13. Exact commands for the slice (for the builder, not run here)

```powershell
git worktree add -b feat/p1-48-foundation-types C:/Users/moizjmj/K/.worktrees/shared-types origin/main
cd C:/Users/moizjmj/K/.worktrees/shared-types
pnpm install --frozen-lockfile
pnpm gen:types                 # creates packages/shared/src/db.generated.ts, ~26 s
pnpm gen:types:check           # exit 0
pnpm -C packages/shared test   # vitest: errors, validation, render
pnpm typecheck
pnpm lint
pnpm -C apps/web build
node scripts/activity-log-check.mjs origin/main
node scripts/agent-preflight.mjs
```

Not runnable locally: `pnpm -C apps/web exec playwright test -c playwright.stack.config.ts` (no Docker); the
`office browser tests` job runs it on the pushed head. Say so in the log (H-23/H-24).

---

## 14. Sources

Repo: `supabase/tests/setup/global-setup.ts` (:17–64), `supabase/tests/helpers/db.ts`, `supabase/config.toml`
(`[api] schemas`, `[db] major_version = 17`), `apps/web/lib/rpc.ts` (:14, :20, :22, :27),
`apps/web/lib/supabase/browser.ts` (:22, :37), `apps/web/lib/outbox/classify.ts` (:15–20, :42, :51),
`packages/import/{package.json,tsconfig.json,vitest.config.ts}`, `package.json` (root scripts, devDeps),
`pnpm-workspace.yaml`, `pnpm-lock.yaml` (importers), `biome.jsonc` (includes, overrides),
`.github/workflows/ci.yml` (`db-tests`, `typecheck`), `node_modules/embedded-postgres/dist/{index.d.ts,index.js}`,
`supabase/tests/shim/supabase-shim.sql`.
Plans: `docs/plans/in-progress/2026-11-05-frontend-structure.md` §3 (lines 36–49), §7 (line 102);
`docs/plans/will-be-implemented/2026-11-21-frontend-backend-alignment.md` §5 (line 63).
Web: [Next.js — transpilePackages](https://nextjs.org/docs/app/api-reference/config/next-config-js/transpilePackages)
(read 2026-11-22; states Turbopack transpiles pnpm/workspace packages automatically under both routers).
Catalogue facts: three embedded Postgres 17 runs on this host, 2026-11-22, queries in §3.2.
