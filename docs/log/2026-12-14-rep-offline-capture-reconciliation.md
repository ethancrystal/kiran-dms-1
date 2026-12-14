# 2026-12-14 · Rep offline capture and read-cache integration

**Source:** selected, still-compatible changes from the preserved kiran-railway source history (459809883), reviewed against the consolidated Kiran DMS outbox and the latest ethancrystal/kiran-dms-1 main branch.

## Integrated

- Added outbox builders for salon notes, new salon proposals, rep order cards, lost-demand capture and visit follow-up scheduling.
- Wired rep order notes, salon proposals, lost-demand capture and visit follow-ups through the existing encrypted outbox. Online order-card submission keeps the database's live availability refusal; only offline or transport failures are queued.
- Added a same-tab, per-user read cache for rep routes, day lists, salons and catalogue options. The cache is deliberately in memory; it does not move salon or visit data into plaintext localStorage. Permission/device refusals are not converted into cached success.
- Added unit coverage for the new action builders and read-cache behavior.
- Kept the newer Kiran DMS outbox drain, retry classification, sync history and encrypted IndexedDB store. The older Railway drain implementation was not copied because it drops newer progress and expiry handling.
- Retained the single-Supabase-project architecture. All rep, office and salon requests continue through the one configured project.

## Verification and boundaries

The referenced RPCs already exist in the retained migration history. This integration adds no database migration. The new/updated tests were not executed during this consolidation; the branch was reviewed structurally and no claim of post-merge test success is made. The P1-08, billing-path and product-group tests/migrations remain as separately integrated work.

## Other reconciliation

The receipt-batch replay migration now sets its audit purpose before inserting stock movements, because the audit trigger snapshots the purpose at insert time. One duplicated inventory-follow-up paragraph was removed from docs/ACTIVITY.md; the remaining status still says the workflow is partially implemented and not verified end-to-end.