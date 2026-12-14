# Railway deployment record — Kiran DMS

**Current configuration checked:** 2026-12-14.
**Application architecture:** one Next.js deployment and one Supabase project for every application surface.
**Historical record:** the 2026-11-21 deployment investigation is preserved at docs/archive/source-worktree-artifacts/railway-deploy-record-2026-11-21.md.

## 1. Supabase architecture — current decision

MJ's 2026-11-25 decision superseded the proposed two-instance design from 2026-11-24. The production application uses one configured Supabase project for all routes:

| Application surface | Routes | Database |
|---|---|---|
| Rep PWA | /app/* | The single configured Kiran DMS project |
| Office | /office/* | The same project |
| Salon portal | /salon/* | The same project |
| Shop | /shop/* | The same project |
| Invitations and authentication | /invite/*, /auth/* | The same project |

The root .env.example is the canonical environment template. The only public Supabase client pair consumed by apps/web/lib/env.ts is:

- NEXT_PUBLIC_SUPABASE_URL
- NEXT_PUBLIC_SUPABASE_ANON_KEY

The configured production ref documented by the current repository is nwxidylbfeciungrqdkm. Do not reintroduce NEXT_PUBLIC_FIELD_SUPABASE_*, NEXT_PUBLIC_OFFICE_SUPABASE_*, multiple browser clients, or per-surface database routing. The older mbtrgtacikkqfyffbgbb identifier is an MCP project target, not a second production database.

NEXT_PUBLIC_FIELD_APP_URL, NEXT_PUBLIC_OFFICE_CONSOLE_URL, and NEXT_PUBLIC_PORTAL_URL are URL/routing settings only; they do not select Supabase projects. NEXT_PUBLIC_APP_SURFACE=all documents the bundled deployment shape and must not be interpreted as a database selector.

## 2. Environment contract

Maintain the environment variables using the root /.env.example and the actual variable consumers in apps/web. Do not copy values from this document; secret values belong in Railway Variables or approved secret stores, never Git.

| Variable group | Names in the checked-in template | Purpose |
|---|---|---|
| Public Supabase client | NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY | The one browser-visible Supabase pair |
| Database connectivity | DATABASE_URL | Database tooling / server-side integrations; not read by apps/web/lib/env.ts |
| Application shape | NEXT_PUBLIC_APP_SURFACE | all for the bundled deployment |
| Public routing URLs | NEXT_PUBLIC_FIELD_APP_URL, NEXT_PUBLIC_OFFICE_CONSOLE_URL, NEXT_PUBLIC_PORTAL_URL | Links only; not separate app deployments or databases |
| Public callback origin | NEXT_PUBLIC_APP_URL | Public origin used for auth callbacks behind a proxy |
| Server-side integrations | CRON_SECRET, CRON_BEARER_TOKEN, MAIL_PROVIDER_TOKEN, REMINDER_FROM_EMAIL, RESEND_API_KEY, RESEND_FROM_EMAIL, RECEIPT_SIGNING_SECRET, AUTH_SECRET | Server-only integration settings as required by the relevant route |

The runtime code must never read a service-role or secret key from a NEXT_PUBLIC_* variable. The Railway project may retain additional server-side Supabase variables required by its current integrations; audit their consumers before adding or removing any. Do not expose their values in logs or documentation.

## 3. Live Railway target — read-only check on 2026-12-14

| Item | Observed value |
|---|---|
| Project | alluring-contentment |
| Project ID | d6f05ff8-69d3-4455-9d3a-dd717cd86431 |
| Environment | production |
| Environment ID | 7507bd15-3df7-4c84-8ded-2c0bb04c1587 |
| Service | kiran |
| Service ID | 1118f93a-679b-4fa2-bdfd-83427a74a031 |
| Region / replicas | iad, 1 replica |
| Live custom domain | www.khentrprises.com (target port 8080) |
| Current builder / runtime | Railpack / Railway Runtime V2 |
| Latest successful deployment | fe994ffa-409b-4b5d-adca-dc38cbf30d31, created 2026-12-11 13:50:58 UTC |
| Current health | Online; 1/1 replicas running; 0 warnings; 0 critical alerts; 0 recent failed deployments |
| Pending staged Railway changes | None |

The live service's observed build configuration is Railpack, not the Dockerfile builder claimed by the archived November 21 record. The root Dockerfile remains in the repository, but do not claim Railway is using it unless a future live service inspection confirms that builder configuration. The latest deployment's metadata did not expose a commit SHA in the inspection response, so this record does not assert one.

This was a read-only status inspection. No Railway variables, service settings, deployment state, or production database were changed.

## 4. Deployment procedure and safeguards

1. Confirm the intended GitHub repository and branch are connected to the kiran service before deployment. The current local consolidation branch is not automatically the deployed branch.
2. Check the Railway service's source, build, deploy, networking, domains, current deployment and staged changes immediately before any deployment.
3. Use the single-project environment contract in /.env.example; do not add field/office Supabase project pairs.
4. Do not write or rotate production variables without MJ's approval for that exact variable change (H-19). A variable write can trigger a new build/deployment.
5. After an approved deploy, inspect the new deployment result and verify the live route, database connectivity and application health. A successful image build alone is not proof of a healthy application.
6. Keep secrets out of Git, documentation, command output and client bundles (H-18, H-20). A suspected leak must be rotated and logged.

## 5. Superseded split-project proposal

The November 24 two-instance proposal, its route registry, tests and Ubuntu runbook are retained under docs/archive/superseded-two-instance-2026-11-24/. They are preserved for provenance only and are not current deployment instructions. See docs/ACTIVITY.md P1-50 and P1-51 for the supersession record.