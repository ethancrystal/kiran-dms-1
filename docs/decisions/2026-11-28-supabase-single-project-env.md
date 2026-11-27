# Decision — one Supabase project, enforced in the environment files

**Date:** 2026-11-28 · **Branch:** fix/outbox-tried-assertion · **Status:** ADOPTED (implements an existing ruling)

## Context

Two hosted Supabase projects were referenced by the workspace's environment files:

| Ref | Where it appeared | What it is |
|---|---|---|
| `nwxidylbfeciungrqdkm` | `apps/web/.env.local`, first block of the root `.env.local`; `.env.example` "Shop/Portal" slot; `docs/deploy/railway-kiran-dms.md` §6 ("the portal database the app reads — work with this one") | The app's database |
| `mbtrgtacikkqfyffbgbb` | second block of the root `.env.local` | Documented as the **MCP project-1 target**, not an app database (`docs/deploy/railway-kiran-dms.md` §6 table) |

Both projects exist, both carry the kiran schema (anon reads are refused with `42501` exactly as the RLS-default design requires), and both were empty at probe time (0 rows in `salon`, `sales_order`, `rep_day`, `visit`, `invoice`). So this was never a data-rescue problem: it was a wiring problem.

Two wiring faults made the duplicate dangerous:

1. The **root `.env.local` declared every Supabase key twice** — one block per project. dotenv keeps the last value, so any script that loads the root file (migration runners, seeds, probes) silently targeted `mbtrgt…` while the Next app — which loads `apps/web/.env.local` — targeted `nwxidy…`.
2. The **root `.env.example` still advertised split-surface projects** (`NEXT_PUBLIC_FIELD_SUPABASE_URL`, `NEXT_PUBLIC_OFFICE_SUPABASE_URL`, plus a four-project "surface map"), inviting a future contributor to reintroduce per-surface databases.

## Decision

**One hosted project serves every surface: `nwxidylbfeciungrqdkm`.** This is not a new decision — it restates MJ's 2026-11-25 ruling (recorded in `docs/reports/2026-11-26-blocker-review.md`, item #149) and the rail deploy record. Split-surface projects remain parked (they were parked on 2026-11-22 — `docs/log/2026-11-22-mj-integration-plan-decision.md`).

"Respective data points" therefore map to **schemas, not projects**: `public` (RLS-scoped business data), `control` (approvals, audit, anomalies), `supplier_vault` (not exposed via PostgREST), `vault_api`, and `app` (RPC write path). The app, the office console, the salon portal and the storefront all read those schemas inside the one project.

## Changes that carry it

| Change | Effect |
|---|---|
| `scripts/env-check.mjs` + `pnpm env:check` | Fails on: a duplicate key in any env file (R1), any project ref other than the canonical one (R2), files disagreeing about the project (R3), `DATABASE_URL`/pooler resolving a different database than the app (R4). Retired refs carry the reason they are refused. |
| Root `.env.local` | Deduplicated to the canonical block only (backup kept alongside, `.env.local.bak-2026-11-28`). |
| Root `.env.example` | Split-surface Supabase variables removed; the one-project rule and the enforcement script are stated at the top. Public URL variables stay — they are routing, not database configuration. |
| `apps/web/.env.example` | Aligned to the same single-project shape and names the enforcement script. |

## Consequences

- A new environment (Railway, a fresh checkout, a test container) has exactly one project to configure; there is no surface-to-project matrix to get wrong.
- Anyone adding a scope (e.g. a shop deployment) adds a schema/role, not a project.
- If a second project is ever needed for real isolation, it must be a new decision record plus a change to `CANONICAL_REF` — not an extra block in an env file.
- Dashboard-side cleanup of the retired `mbtrgt…` project is MJ's action; this record only stops the repo from pointing at it.

## Verification

- `pnpm env:check` → `OK (4 file(s), one project: nwxidylbfeciungrqdkm)`.
- Probe evidence: both projects answered `42501` on `public.salon` with their publishable key (schema present, RLS on); service-key counts returned 0 rows on both, so nothing was migrated off the canonical project by this change.
