# 2026-11-24 06:35 PKT · AutoClaw Agent · nemotron-3-ultra · feat/frontend-robustness-audit · TASK

**Task:** repair the re-verification probe harness that made the three known db:test failures (reverify3/4/5-attacks) persist, so the frontend branch could merge with all required checks green.

**What / why:** each verifier spawns a Node probe from a temporary directory and transpiles the real browser/page sources with the repo TypeScript. The probes replaced only the alias imports they were written against. When the app gained new alias imports (the shared page-state component in the rep page), the transpiled modules still contained raw "@/..." specifiers, which plain Node cannot resolve outside the Next build. The failures were harness defects, not product regressions; the assertions themselves were untouched.

**Evidence:**

- Root cause read from the failing probe output: `ERR_MODULE_NOT_FOUND: Cannot find package '@/components' imported from /tmp/kiran-rv5-*/page1.mjs`, and earlier `@/lib` for browser-only probes.
- Fix: the probes now also transpile `apps/web/components/page-state.tsx` (with JSX enabled) and map `"@/components/page-state"` to that module; `reverify3` needed no extra mapping because its browser source on this branch has no instance module.
- Targeted runs, cwd /home/kiran-dms-ui-audit:

```
pnpm exec vitest run --config supabase/tests/vitest.config.ts reverify3-attacks.test.ts
  -> Test Files 1 passed; Tests 11 passed
pnpm exec vitest run --config supabase/tests/vitest.config.ts reverify4-attacks.test.ts
  -> Test Files 1 passed; Tests 12 passed
pnpm exec vitest run --config supabase/tests/vitest.config.ts reverify5-attacks.test.ts
  -> Test Files 1 passed; Tests 17 passed
```

- Static checks after the edit: `pnpm typecheck` exit 0; `pnpm lint` exit 0 (46 warnings / 39 infos, baseline); `pnpm -C apps/web test` 30 passed; Playwright e2e already recorded on the branch head at 123 passed before this test-only change.
- No assertion, expectation or skip was changed; only the module loading around the probes.

**Not run here:** the full `pnpm db:test` locally (the WSL host stalls in log-check-rulings.test.ts, recorded before) and the stack e2e suite. CI is the authority for both after the push.

**Security checklist:**
- [x] RLS/policies unchanged (H-13) — test harness only
- [x] Append-only respected (H-06, H-07)
- [x] No mutation path touched (H-08)
- [x] Audit trigger/hash chain untouched (H-17)
- [x] No vault/supplier/cost data in the diff (H-01, H-05)
- [x] No secrets or real personal data in the diff (H-02, H-03, H-20): probes still use placeholder env values
- [x] Governance powers unchanged (H-15)
- [x] No control weakened or skipped (H-16): the verifier expectations are byte-for-byte intact; the harness only resolves the modules under test
- [x] Docs match code; deviations logged (H-25)
- [x] Evidence recorded from real commands (H-23, H-24)

**Next / needs:** CI re-run on the pushed head; if migrations + RLS and office browser jobs pass, PR #147 is clear to merge.
