# 2026-12-14 03:04 PKT · Hermes · Mini 4.5 · VERIFICATION · TASK
**Task:** Verify the restore of the 27 product images deleted by the main merge (commit 17f04e5 on branch VERIFICATION) and apply the owner's decision to keep only the 31-SKU catalogue set.
**What / why:** The merge into VERIFICATION dropped 27 product images that existed before commit 78be125. The restore was committed as 17f04e5 with no log entry, so the task had no evidence trail. This entry records what the restore actually contains and whether it restores anything the current catalogue uses.
**Evidence:**
- `git show --stat 17f04e5`: 27 files added, 0 deletions, all under apps/web/public/products, sizes 55,048 to 84,548 bytes.
- Blob equality: for each of the 27 paths, `git rev-parse 17f04e5:path` equals `git rev-parse 78be125^:path`. Result 27 identical, 0 mismatch. The files are byte-identical to the pre-deletion blobs, not re-encodes.
- Format check: all 27 start with the PNG signature and parse as non-trivial images. checked 27, bad 0.
- Deletion cause: commit 78be125 "feat(catalog): use attached 31-SKU catalogue with dummy images" deleted those 27 paths. The catalogue VERIFICATION seeds is 20261210003000_seed_kh_actual_catalogue_31_one_unit.sql, which builds paths from md5 of kh-prod-31 and kh-img-31 (32 hex characters), and migrations 20261204133000 and 20261206090000 clear any kh-prod-27 path. The 27-product seed with kh-prod-27 does not exist on this branch.
- Reference check: `git grep` for every restored filename across all refs returns 0 hits in code, migrations or seeds. No product row on VERIFICATION points at a restored path.
- Net effect: the restore is exact as a file restore but unreferenced by the current catalogue. It brings back the 27-product-era images that the 31-SKU switch deliberately replaced; the live catalogue uses the 32-hex images already present on the branch.
- Id mapping: the 31-SKU seed has 31 rows but 27 distinct product names, so it produces 27 product ids. All 27 hex32 image directories in the tree match md5(kh-prod-31:name) exactly (27/27). None of the 34 UUID-named directories match any kh-prod-31 or kh-prod-27 id.
- Reference check for the 34 UUID directories: `git grep` for their filenames across every ref returns 0 hits in code, migrations or seeds. No product row on VERIFICATION points at a restored path.
- Decision applied: kept only the 31-SKU set (27 hex32 directories). Removed the 34 UUID-named directories, being the 27 restored by 17f04e5 and the 7 from the snapshot overlay ed56b38. The tree now holds 27 image directories, all of them belonging to the 31-SKU seed.
- `git status` in the worktree shows those removals and this entry, staged and not committed. VERIFICATION has no upstream remote.
**Next / needs:** Nothing outstanding on this task. If the 27-product seed is ever meant to return, the 31-SKU seed and the two clear migrations (20261204133000, 20261206090000) must be reconciled first; that is a schema decision, not a file restore.

Security checklist (tick honestly):
[x] No policy, grant, revoke, trigger, threshold or MFA control touched
[x] No secrets, real personal data or real supplier data in the diff
[x] No control weakened, skipped or temporarily disabled
[x] Asset-integrity checks run: 27 of 27 restored blobs byte-identical and valid PNGs before pruning; 34 unreferenced UUID directories removed after the id mapping. No database or application suite was run for this asset-only change.