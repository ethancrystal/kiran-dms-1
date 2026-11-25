# 2026-11-24 07:05 PKT · AutoClaw Agent · nemotron-3-ultra · feat/frontend-visual-pass · TASK

**Task:** Phase C visual pass, slice 1 — a spacing/radius/elevation token set, focus styles, sticky office topbar with the current page name, on top of the merged Phase A/B work.

**What / why:** audit `docs/audit/2026-11-24/frontend-ux-audit.md` F11/F12: one thin stylesheet with ad-hoc spacing and no elevation or focus language; the office header never said which page you were on. This slice establishes the tokens before pages are restyled one by one, so later slices change values, not structure.

**Evidence:**

- `apps/web/app/globals.css`: added `--space-1..4`, `--radius-s`, `--radius`, `--shadow`, `--shadow-lg` (light and dark); h1 size/leading; card shadow and padding from tokens; button/btn radius, shadow, hover and active states; input/textarea/select `:focus-visible` outline; sticky topbar with `.page-title`.
- `apps/web/components/page-title.tsx`: new `CurrentPage` renders the route's page name for the shell header; `PageTitle` still owns document.title.
- `apps/web/app/office/(shell)/layout.tsx`: the topbar now shows `Kiran DMS · current page`.
- Checks run for real:

```
pnpm typecheck            exit 0
pnpm lint                 exit 0 (46 warnings / 39 infos, baseline)
pnpm -C apps/web test     30 passed
pnpm -C apps/web test:e2e 123 passed
```

Not changed: no layout grid or page content; that is the next slice.

**Security checklist:**
- [x] RLS/policies unchanged (H-13) — presentation only
- [x] Append-only respected (H-06, H-07)
- [x] No mutation path touched (H-08)
- [x] Audit trigger/hash chain untouched (H-17)
- [x] No vault/supplier/cost data in the diff (H-01, H-05)
- [x] No secrets or real personal data in the diff (H-02, H-03, H-20)
- [x] Governance powers unchanged (H-15)
- [x] No control weakened or skipped (H-16): sticky header adds context, hides nothing
- [x] Docs match code; deviations logged (H-25)
- [x] Evidence recorded from real commands (H-23, H-24)

**Next / needs:** continue Phase C slice 2 (office overview cards and section rhythm), then the rep shell and salon portal. MJ can stop after any slice.
