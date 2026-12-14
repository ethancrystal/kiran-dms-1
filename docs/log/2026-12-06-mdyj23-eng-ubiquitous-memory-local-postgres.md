# 2026-12-06 23:17 PKT · GitHub Copilot · Auto · mdyj23-eng-ubiquitous-memory · TASK
**Task:** Install and verify a local PostgreSQL server for repository database work.
**What / why:** Prepare the feature-worktree environment for local/Postgres-backed repository commands. No production or hosted database access.
**Evidence:** pnpm agent:preflight passed: worktree clean and governance files present. The host account is not in sudoers, so apt-get package installation could not run. Docker is available and PostgreSQL is already running locally in container supabase_db_kiran-e2e-isolated. docker exec psql verification returned PostgreSQL 17.6 on x86_64-pc-linux-gnu, compiled by gcc (GCC) 15.2.0, 64-bit. A standalone PostgreSQL 17.12 container was started at 127.0.0.1:5432 as kiran-postgres-local and verified with pg_isready and psql. pnpm install --frozen-lockfile restored dependencies. KIRAN_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/kiran pnpm db:test passed: 85 test files, 5989 tests passed, 6 expected failures, 10 todo.
**Next / needs:** The local PostgreSQL container remains available for database work; no production or hosted database was accessed.

Security checklist (tick honestly):
[x] RLS enabled+forced; no database objects changed (H-13)
[x] Append-only respected; no database objects changed (H-06, H-07)
[x] Mutations via SECURITY DEFINER fn, no database objects changed (H-08)
[x] Audit trigger present; no database objects changed (H-17)
[x] No vault/supplier/cost data outside vault (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers unchanged; no AAL2 change (H-15)
[x] No control weakened, skipped or temporarily disabled (H-16)
[x] Docs match code; no code change (H-25)
[x] Tests actually run or not applicable; local setup evidence to be recorded (H-23, H-24)