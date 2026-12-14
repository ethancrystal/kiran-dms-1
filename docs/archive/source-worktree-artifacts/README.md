# Consolidation source archive manifest

Date: 2026-12-14
Destination worktree: /home/kiran/kiran-dms1
Source archive root on the WSL host: /home/kiran/merge-backups/2026-12-14/

These archives are recovery/provenance artifacts. Temporary PostgreSQL data directories and process markers are intentionally not copied into the application tree.

## Dirty worktrees

| Archive | Captured source | Integration disposition |
|---|---|---|
| windows-dirty-snapshots/K-billing-path.tar.gz | Windows K-billing-path | Code, test, migration and activity log integrated; preservation commit 7a038bb on its source branch |
| windows-dirty-snapshots/coherent-defects.tar.gz | Windows coherent-defects | Product-group helper, tests, office UI and log integrated; preservation commit 6fb9946 |
| windows-dirty-snapshots/p1-08-approvals.tar.gz | Windows K/.worktrees/p1-08-approvals/.zwork | P1-08 application branch merged; scratch DB clusters, Vitest scratch config, parser and logs retained outside Git |
| windows-dirty-snapshots/takeover.tar.gz | Windows takeover | Only an exit marker; retained, no product source delta |
| windows-dirty-snapshots/v1-completion.tar.gz | Windows v1-completion | The uncommitted 2026-11-25 implementation plan copied to docs/archive/source-worktree-artifacts/ |
| windows-dirty-snapshots/v1-impl-b.tar.gz | Windows v1-impl-b | Temporary Postgres cluster, process markers and diagnostic helper only; retained outside Git |
| windows-dirty-snapshots/verification-verify.tar.gz | Windows verification-verify | The staged removal of obsolete UUID image files and evidence log integrated; preservation commit 5471ed5 |

## Git history bundles

- kiran-dms1-all-refs-before-consolidation.bundle: Linux source repo refs before consolidation.
- windows-K-all-refs.bundle: Windows K refs before the three dirty-source preservation commits.
- windows-K-latest-full.bundle: refreshed Windows K refs after those preservation commits.
- source-repo-bundles/mdyj23.bundle, laviezah-dms.bundle, and kiran-railway.bundle: complete imported source histories.

P1-08 scratch archive SHA-256: 4cf3e55d75c94c3be00dd54f6d1e3534b19c983047686b2e7d2dc79ab6ee733c.

A final consolidated bundle is generated after the integration branch is committed.