# 2026-11-24 18:20 PKT · AutoClaw Agent · nemotron-3-ultra · feat/frontend-visual-pass · TASK

**Task:** Phase C slice 2 — make the three office overview tables keep their column meaning on a phone (audit F6), continuing `docs/audit/2026-11-24/frontend-ux-audit.md`.

**What / why:** the overview page carries the placed, waiting and delivered lists as wide tables. Below 40 rem the shared rule stacks every table and hides its headings unless the table opts in with class data-table and each cell carries data-label. The devices tables were converted in Phase A; the overview tables were not.

**Evidence:**

- `apps/web/app/office/(shell)/page.tsx`: all three tables now use class data-table and each of their 15 cells carries data-label from its heading (When, Salon, Placed by, Amount, Now; Salon, Still to deliver, Waiting, Who delivers, Next step; Invoice, Salon, Amount, When, Delivered by).
- Checks run for real:

```
pnpm typecheck   exit 0
pnpm lint        exit 0 (46 warnings / 39 infos, baseline)
pnpm -C apps/web test   30 passed
```

Not run here: the browser suite (the office pages need a signed-in stack; the previous full e2e on this branch head was 123 passed before this markup-only change).

**Security checklist:**
- [x] RLS/policies unchanged (H-13) — markup only
- [x] Append-only respected (H-06, H-07)
- [x] No mutation path touched (H-08)
- [x] Audit trigger/hash chain untouched (H-17)
- [x] No vault/supplier/cost data in the diff (H-01, H-05)
- [x] No secrets or real personal data in the diff (H-02, H-03, H-20)
- [x] Governance powers unchanged (H-15)
- [x] No control weakened or skipped (H-16)
- [x] Docs match code; deviations logged (H-25)
- [x] Evidence recorded from real commands (H-23, H-24)

**Next / needs:** continue Phase C with the rep shell and salon portal, then the office inner pages; MJ can redirect the visual direction at any slice.
