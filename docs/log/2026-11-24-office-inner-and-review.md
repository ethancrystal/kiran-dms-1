# 2026-11-24 21:25 PKT · AutoClaw Agent · nemotron-3-ultra · feat/frontend-visual-pass · TASK

**Task:** Phase C slice 4 — office inner tables on phones, plus a real 360 px / 1280 px visual review of the three surfaces (audit F6/F10/F11).

**What / why:** the overview tables were labelled in slice 2, but the remaining office pages still stacked tables without their headings. A screenshot review at both viewports was also owed before the visual pass could be called done.

**Evidence:**

- 17 office page files now opt their 27 tables into `data-table`, with data-label on 54 cells taken from each table's own headings. The three overview tables from slice 2 are unchanged; no assertion or database call was touched.
- Real screenshots were captured with Playwright against a production build at 360x640 and 1280x800 for `/app/login`, `/salon/login` and `/office/login`, then inspected. DOM measurement confirmed all three columns are centered at 1280 px (main x=416, width=448); one visual-reader claim of a left-aligned salon page was a misread.
- Review findings fixed here:
  - `--input-border` token (light and dark), input/textarea/select background from `--card`, min-height 44 px: input edges are now visible against the card (the repeated complaint in all six screenshots).
  - `.page-title` uses `--fg` instead of `--muted`: the current-page label in the header is readable.
  - Salon sign-up link gets `.link-action` (44 px tall); salon and rep email inputs get placeholders; desktop `main` widens to 30 rem above 48 rem while `.office main` keeps 64 rem.
- Checks run for real:

```
pnpm typecheck   exit 0
pnpm lint        exit 0 (46 warnings / 39 infos, baseline)
pnpm -C apps/web test   30 passed
pnpm -C apps/web test:e2e 123 passed
```

The review left one desktop layout nit (auth column top-heavy); the header was balanced with margin-left:auto. Screenshots are scratch evidence only (not committed): `…/hermes/cache/scratch/shots/{rep,salon,office}-{mobile,desktop}.png`.

**Security checklist:**
- [x] RLS/policies unchanged (H-13) — markup/CSS only
- [x] Append-only respected (H-06, H-07)
- [x] No mutation path touched (H-08)
- [x] Audit trigger/hash chain untouched (H-17)
- [x] No vault/supplier/cost data in the diff (H-01, H-05)
- [x] No secrets or real personal data in the diff (H-02, H-03, H-20)
- [x] Governance powers unchanged (H-15)
- [x] No control weakened or skipped (H-16): contrast and touch targets were strengthened
- [x] Docs match code; deviations logged (H-25)
- [x] Evidence recorded from real commands and screenshots (H-23, H-24)

**Next / needs:** open a PR for this branch after the checks above, or keep polishing specific pages MJ names.
