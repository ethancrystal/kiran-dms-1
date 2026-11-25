# 2026-11-25 23:19 PKT · AutoClaw · Claude · branch dependabot/npm_and_yarn/minor-patch-084fc5ffaf · TASK
**Task:** the dependabot minor-patch pull request 152 (biome 2.3.15 to 2.6.8, @playwright/test 1.63.0 to 1.65.1, @supabase/supabase-js 2.118.0 to 2.119.2): make its `lint + format (Biome)` job pass without weakening a check, and without editing a verifier-authored test under H-23.

**What / why:** the bump itself is three manifest files, so the job failed on code that predates it — 2.6.8 reports 9 errors where 2.3.15 reported none: four lint errors and five files the newer formatter wants reflowed. The lint errors were 2 x `suspicious/noArrayIndexKey` (`apps/web/components/form-error-summary.tsx:51`, `apps/web/app/office/(shell)/settings/page.tsx:320`) and 2 x `suspicious/noDuplicateTestHooks` (`supabase/tests/reverify9-attacks.test.ts:148,149`). Each was fixed on its merits rather than by relaxing the rule globally:
- `form-error-summary.tsx`: the key was `${e.field}-${i}`; the list is derived from the submitted errors, so it is keyed by `${e.field}-${e.message}` and the now-unused index parameter is dropped.
- `settings/page.tsx`: the two bank accounts are a fixed positional pair — every handler reads and writes by index (`set(i, k, v)`, `filter((_, j) => j !== i)`) and the list is never reordered — so the position really is the row identity. Recorded as a one-line `biome-ignore` with that reason instead of inventing an id.
- `reverify9-attacks.test.ts`: false positive. The file imports `describe, expect, it` only and defines its own `const before = (heading, lines) => (t) => ...` string helper at line 102; 2.6.8 reads two calls in one `it` as duplicate hooks. The file is verifier-authored and changes only with MJ's approval (H-23), so a narrow override in `biome.jsonc` turns the rule off for that one file, with the reason written beside it — the helper is not renamed underneath the verifier.
- The five files the new formatter reflows (`audit-fixes`, `catalogue-prices`, `investors`, `office-cash`, `payments` test files) were formatted with `biome format --write`; formatting only, no logic touched.

**Evidence:**
- Before: `pnpm lint` in the worktree at 9ee8e86 gave `Found 9 errors. Found 64 warnings. Found 3 infos.` and exit 1, matching CI job 139256980860 at 13s.
- After: `pnpm lint` gives `Checked 318 files in 2s. No fixes applied.` and exit 0 — zero errors, warnings unchanged at 64.
- `pnpm typecheck`: exit 0 across the three workspace projects (apps/web, packages/import, packages/shared) plus the supabase tests project.
- Not run: the browser and database jobs of this pull request. The bump also moves Playwright 1.63 to 1.65 and supabase-js to 2.119.2, and those jobs are the proof for that half; this entry proves the lint job only.

**Next / needs:** watch the other jobs on this pull request. If Playwright 1.65 or supabase-js 2.119 breaks an e2e or DB test, the fix belongs to that bump and may be a reason to split the group update rather than paper over it. The `recommended` field in `biome.jsonc:19` is deprecated in 2.6.8 and still works; `biome migrate` is a separate, deliberate config change and was not run here.

Security checklist (tick honestly):
[x] RLS enabled+forced; policies and role x table tests added/updated (H-13) - n/a, lint and formatting only
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) - n/a, no database object touched
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) - n/a, no function touched
[x] Audit trigger present; hash chain verifies (H-17) - n/a, unchanged
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) - n/a, no data or fixture added
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20) - one key expression, one config override, formatting
[x] Governance powers still owner-only + AAL2 (H-15) - n/a, no grant or role logic touched
[x] No control weakened, skipped or temporarily disabled (H-16) - no rule disabled globally; the only rule turned off is scoped to one verifier file where it is a false positive, and it is written down with the reason
[x] Docs match code; deviations logged (H-25) - the config override carries its reason inline and this entry records it
[x] Tests actually run; real results recorded (H-23, H-24) - lint and typecheck results above; the browser and database jobs are listed as not run
