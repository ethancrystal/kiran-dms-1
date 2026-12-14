# 2026-12-14 · Single-project deployment record reconciled

**Scope:** bring the live Railway record, execution map, and environment unit tests into alignment with the November 25 one-Supabase-project decision already present in the current Kiran DMS main line.

**Changes:** the November 21 split-project Railway investigation is preserved under docs/archive/source-worktree-artifacts/; the active Railway record now documents the one-project environment contract and the read-only live state observed on December 14. The execution map no longer points at the superseded November 24 two-instance plan. The stale resolveSupabaseEnv split-project test cases were replaced with tests for the URL/key guards actually exported by apps/web/lib/env.ts. The root .env.example now distinguishes the two public client values from DATABASE_URL.

**Live Railway observation:** project alluring-contentment, environment production, service kiran; latest successful deployment created 2026-12-11 13:50:58 UTC; current service online with one running replica, no health alerts, and no staged changes. The live service reports Railpack / Railway Runtime V2 and www.khentrprises.com on port 8080.

**Safety:** no production variables, service configuration, deployment, or database were changed. Historical split-project code and deployment material remain archived, not deleted.