# 2026-11-24 01:05 PKT · AutoClaw Agent · Claude · base-repository-decision · DECISION

**Task:** P1-52 (which repository is the base of record: kiran-dms main b3e59a2, or kiran-dms-google e7a7198)

**What / why:** MJ asked which repository is complete and said to use that one. Both were measured on 2026-11-24 rather than judged from commit dates, because the newer-timestamped repository is the emptier one.

**Decision: kiran-dms stays the base of record; kiran-dms-google is a harvest source, never a base.**

Measurements, taken the same day:

| Measure | kiran-dms (b3e59a2) | kiran-dms-google (e7a7198) |
|---|---|---|
| Commit history | Full project history, 103 commits ahead of the roles branch alone | 8 commits, starting at an Initial commit on 2026-11-22; a squashed snapshot, no shared ancestry |
| Migrations | 57, newest 20261122120000 | 60, newest 20261122030000 |
| Database test files | 65 | 64 |
| Browser specs | 16 files, 172 test declarations | 19 files |
| Log entries and protocol | 155 entries, ACTIVITY board, execution map, plan set | Fresh repository: no accumulated record |
| Two-instance routing | Ported today, commit f8ee1bb | Present since its own commit e7a7198 |

Why the base is not the newer repository: its history has no ancestry with this project, so every one of the 103 commits main gained after the snapshot would have to be reconciled by hand; its migration set is a superset in file count but a subset in date, so "more files" does not mean more work; and it carries no log, no protocol history and no CI record. Completeness for this project means accumulated verified work, and that is here.

What kiran-dms-google is nonetheless ahead on, and must be harvested as separate slices against main:

1. Google Sign-In with `/auth/callback?surface=field` and `lib/client-auth-redirect.ts`. Not a Phase 1 requirement today, so it is a decision for MJ, not an automatic port.
2. `cachedRpc` offline caching for the field app, introduced with its instance consolidation. This overlaps P1-09 and needs its own slice and tests.
3. The per-RPC instance registry (`APP_RPC_INSTANCE_FLAGS`, `resolveRpcInstance`). Recorded as an open question: route rule versus per-RPC flags.
4. Route map popups, keyboard-accessible pins and a legend.
5. Low-stock indicators in the salon catalogue, with migration 20261122030000.
6. Three browser suites this repository lacks: `role-routing-and-stock`, `route-comments-and-outbox`, `supabase-instances`. They test features that partly exist here, so each needs checking before it is copied, not after.

**Evidence:** read-only. Both measurements are listings and counts; nothing was written to either repository's history by this decision.

```
# this repository, /home/kiran-canonical at b3e59a2
ls supabase/migrations/*.sql | wc -l        -> 57
ls supabase/tests/*.test.ts | wc -l         -> 65
ls apps/web/e2e/*.spec.ts | wc -l           -> 16
ls docs/log/*.md | wc -l                    -> 155

# kiran-dms-google, through the GitHub connector (private; 404 unauthenticated)
list_commits                                -> 8, head e7a7198, initial commit 2026-11-22
contents supabase/migrations                -> 60 files, newest 20261122030000
contents supabase/tests                     -> 64 test files
contents apps/web/e2e                       -> 19 spec files
contents apps/web/app                       -> api, app, auth, offline, office, salon, shop
```

Not run: any build, test or clone of kiran-dms-google. It stays unclonable without a credential, and nothing has been executed from it.

**Next / needs:** (1) MJ decides on item 3, route rule or per-RPC flags, since both now exist in different repositories. (2) Items 1, 2, 4 and 5 become slices in the order that serves Gate A and Gate B; none is started. (3) A credential or a public repository is still needed before anything from kiran-dms-google can be executed rather than read.