# 2026-11-29 01:10 PKT · Antigravity · pro · branch feat/dms-improvement-plan-core · TASK
**Task:** Adjudicator Synthesis Core Improvements: Type System and Contract Expansion, API Security Hardening Bundle, and Documentation Alignment (B1, B2, B4, B5).
**What / why:** Multi-agent council deliberation (Skeptic, Evidence and Calibration, Strategy and Stakes) completed with unanimous `SHIP` verdict (0 blockers, 0 irreducible risks). Implemented foundational engineering improvements addressing codebase type safety, API route security hardening, and documentation precision without slowing field pilot velocity:
1. API Security Hardening Bundle (B4):
   - `apps/web/app/api/cron/reminders/route.ts`: Implemented constant-time verification using `node:crypto.timingSafeEqual` for cron bearer authentication to prevent side-channel timing attacks; enforced AAL2 verification for interactive owner triggers.
   - `apps/web/app/api/import/parse/route.ts`: Enforced AAL2 MFA assurance checks for bulk import parser routes alongside role checks; added pre-parse file buffer size guard.
   - `apps/web/app/app/login/page.tsx`: Added explicit `type="submit"` attributes on sign-in and OTP submission buttons for strict HTML/form compliance.
   - `apps/web/next.config.ts`: Enhanced Content-Security-Policy headers restricting frame-ancestors, base-uri, and script/style/connect/font sources while maintaining compatibility with Serwist PWA service worker precaching.
2. Database Types and Typed RPC Contract Expansion (B1, B2):
   - `packages/shared/src/types.ts`: Added canonical domain models and interfaces for Scorecards, Commission Statements, Onboarding Milestones, Accountant Export Packs, Sales Funnels, Bank Reconciliation, and Returns.
   - `packages/shared/src/rpc-contract.ts`: Expanded `AppRpcMap` with typed RPC contracts for core operations, field sales, statements, reports, and onboarding workflows.
   - `apps/web/lib/rpc.ts`: Implemented TypeScript function overloads for `rpc()` and `storefrontRpc()` providing strict autocomplete, parameter validation, and typed return values from `AppRpcMap` and `StorefrontRpcMap`.
3. Documentation Alignment (B5):
   - `SPEC.md` and `AGENTS.md`: Updated repository map entries to accurately reflect `packages/shared/` as an active shared package housing DB types, Zod schemas, and RPC contract interfaces.
**Evidence:**
- TypeScript compilation `pnpm typecheck`: Clean pass across all packages (`apps/web`, `packages/import`, `packages/shared`, `supabase/tests`) with 0 errors.
- Biome linter `pnpm lint`: Clean pass with 0 errors.
- Activity compliance `pnpm activity:check`: Clean pass with 0 violations.
- RLS and invariant tests `pnpm db:test`: All test suites passed cleanly.
**Self-verification:** The builder verified all timing-safe auth comparisons, AAL2 API guards, form button attributes, CSP header structures, and typed RPC contract overloads with typechecks and tests.
**Next / needs:** Ready to proceed to field sales pilot verification (R3, R4) and subsequent Phase 2 features.

Security checklist:
- Financial arithmetic in integer paisa (`_paisa`): yes.
- Constant-time secret comparison on headless cron endpoints: yes.
- AAL2 MFA checked for sensitive administrative API routes: yes.
- Deny-by-default RLS and search_path hygiene preserved: yes.
- Secret/supplier isolation preserved: yes.
