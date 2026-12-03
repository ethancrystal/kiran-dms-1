# Production Supabase migrations

Production migration writes run only from the manually dispatched
`.github/workflows/production-migrations.yml` workflow. Do not run
`supabase db push`, `scripts/apply-kiran-migrations.mjs`, `apply_migration`, or
SQL writes directly against production. The workflow never uses a local `.env`
file.

## Owner setup

Before enabling deployments, an owner must configure GitHub repository
**Settings → Environments → production**:

1. Require approval from the owner before deployment and prevent self-review.
2. Restrict deployments to the `main` branch.
3. Add `SUPABASE_DB_URL` as an environment secret only. It must identify
   `nwxidylbfeciungrqdkm`; the workflow checks the direct host or pooler
   username without logging the URL.
4. Add the environment variable `PRODUCTION_MIGRATIONS_ENABLED=true` only after
   the reviewer rule, branch restriction, and secret are configured.

Repository branch protection must already require the relevant CI checks before
migrations are merged. This workflow does not change branch protection.

## Running one migration

After the migration is reviewed, merged to `main`, and its required checks pass,
dispatch **production migrations** from `main`. Enter the exact 14-digit
migration version and `APPLY-<version>` as confirmation. The production
environment approval is required for every run.

The workflow runs Supabase CLI's dry run and refuses to write unless exactly
that one migration is pending. It then pushes and dry-runs again to verify that
no migration remains pending. It does not use `--include-all`. Any migration
history mismatch, multiple pending migrations, wrong project, missing gate,
or unexpected CLI output stops the run before the push.

This gate is not a migration-history repair tool. The current production
ledger/schema drift and unresolved owner decisions must be reconciled, and the
relevant migration tests must pass before enabling or dispatching a release.
The existing local `.env` or session-pooler URL is not used by this workflow.
