# 2026-11-24 20:50 PKT · AutoClaw Agent · nemotron-3-ultra · feat/frontend-visual-pass · TASK

**Task:** Phase C slice 3 — one shared surface header for the rep PWA and salon portal (audit F10/C12).

**What / why:** the office shell gained a sticky topbar that names the current page in slice 1, but the two client surfaces still opened with no branding or route context. This slice adds the same quiet header there, using the page-name map already written for document titles.

**Evidence:**

- New `apps/web/components/surface-header.tsx`: Kiran DMS + current page name (+ optional hint), rendered through the existing CurrentPage component.
- `apps/web/app/app/layout.tsx`: the header is shown when the rep gate allows the page; gate/error states keep their existing explanatory layout.
- `apps/web/app/salon/layout.tsx`: the header wraps every salon page, including sign-in and sign-up.
- `apps/web/app/globals.css`: `.surface-header` is sticky, constrained to the 28 rem phone column, and uses the spacing/border/shadow tokens from slice 1.
- Checks run for real:

```
pnpm typecheck            exit 0
pnpm lint                 exit 0 (46 warnings / 39 infos, baseline)
pnpm -C apps/web test     30 passed
pnpm -C apps/web test:e2e 123 passed
```

**Security checklist:**
- [x] RLS/policies unchanged (H-13) — presentation only
- [x] Append-only respected (H-06, H-07)
- [x] No mutation path touched (H-08)
- [x] Audit trigger/hash chain untouched (H-17)
- [x] No vault/supplier/cost data in the diff (H-01, H-05)
- [x] No secrets or real personal data in the diff (H-02, H-03, H-20)
- [x] Governance powers unchanged (H-15)
- [x] No control weakened or skipped (H-16): the header adds context and hides nothing
- [x] Docs match code; deviations logged (H-25)
- [x] Evidence recorded from real commands (H-23, H-24)

**Next / needs:** office inner pages and a visual review at 360 px and 1280 px. MJ can redirect the look at any slice.
