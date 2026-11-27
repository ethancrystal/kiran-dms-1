# 2026-11-28 · AutoClaw · feat/minimal-coherent-scope · TASK

**Task:** CI repair for pull request 164 (slice M1-M3 order issuance), gate "migrations + RLS matrix". Areas: supabase/tests/order-issuance.test.ts, supabase/tests/verifier-attacks.test.ts, this entry. No business semantics changed.

**What / why:** The gate failed on defects in the test harness, not in the migration. Successive repairs took the targeted suite from 18 failing to 8 failing; the last approved batch fixed: (a) cross-user replay expectation now follows the migration's documented issuer-only rule; (b) one test read the invoice before issuing it (reordered); (c) a missing SQL column alias produced NaN; (d) location probes moved from a draft to a confirmed order (status check fires first); (e) a status filter added to one test query to mirror app.salon_exposure; (f) optional chaining in paymentState so a nonexistent order does not crash; (g) a fresh-credit-salon helper so paying tests stop sharing one salon's FIFO allocation ledger. The migration file is untouched by this batch.

**Evidence:** 13 earlier accepted edits plus this final batch; targeted pnpm db:test was 18 failing -> 8 failing before the batch. The post-batch rerun was NOT executed before the orchestrator stopped the run (credit limit) - verify it first. Committed 2026-11-28; not yet pushed at commit time. MJ open questions (issuance action vs click, reversal > Rs 10,000, cash below zero, N days, source warehouse, commission stamping) remain open and unanswered by this change.

Security checklist (tick honestly): no policy, grant, revoke, trigger or threshold touched; no test deleted, skipped or loosened; test-only diff; no secrets or real data (synthetic fixtures only).

**Next / needs:** run pnpm agent:preflight, then targeted pnpm db:test -- -t order-issuance and -t verifier-attacks, then lint/typecheck/activity:check, then push. Merge remains MJ-only.
