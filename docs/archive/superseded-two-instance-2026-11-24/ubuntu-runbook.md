# Ubuntu runbook — install, run and verify Kiran DMS locally

For Ubuntu 22.04, 24.04 or 26.04 LTS (including WSL2). Package manager is **pnpm** everywhere; this repository never uses `npm run`, `yarn` or `bun` for its scripts, and a `package-lock.json`, `yarn.lock` or `bun.lock` must never be created.

The two Supabase instances this app talks to are defined once, in [supabase-instances.md](supabase-instances.md).

## 1. System packages

```bash
sudo -S -p '' apt-get update
sudo -S -p '' apt-get install -y build-essential ca-certificates curl xz-utils libicu-dev unzip git
```

`libicu-dev` is for the database tooling, `build-essential` for native modules.

## 2. Node, pnpm, bun

Node must satisfy `engines.node >= 22` (`package.json`).

```bash
# Node 22 LTS from the official tarball (no third-party apt repo)
V=v22.23.5
F=node-$V-linux-x64
curl -fsSL -o /tmp/$F.tar.xz https://nodejs.org/dist/$V/$F.tar.xz
sudo -S -p '' mkdir -p /usr/local/lib/nodejs
sudo -S -p '' tar -xJf /tmp/$F.tar.xz -C /usr/local/lib/nodejs
sudo -S -p '' ln -sf /usr/local/lib/nodejs/$F/bin/{node,npm,npx} /usr/local/bin/

node -v    # v22.23.5

# pnpm pinned by the packageManager field
sudo -S -p '' /usr/local/bin/npm install -g --prefix /usr/local pnpm@10.33.4
pnpm -v    # 10.33.4

# bun, optional: only useful for ad-hoc scripts, never for this repo's scripts
curl -fsSL https://bun.sh/install | bash
sudo -S -p '' ln -sf "$HOME/.bun/bin/bun" /usr/local/bin/bun
```

## 3. Docker and Supabase CLI (only for the real-stack tests)

`pnpm db:test` uses an embedded Postgres and needs neither. `pnpm test:e2e:stack` needs a Docker daemon and the Supabase CLI.

```bash
sudo -S -p '' apt-get install -y docker.io docker-compose-v2
sudo -S -p '' usermod -aG docker "$USER"      # log out and back in afterwards

supabase --version                   # 2.x
```

## 4. Browser for Playwright

```bash
cd apps/web
sudo -S -p '' -E env "PATH=$PATH" pnpm exec playwright install-deps chromium
pnpm exec playwright install chromium
```

## 5. Install the workspace

```bash
cd <repo>
CI=true pnpm install --frozen-lockfile   # CI=true only when node_modules came from another OS
```

A `node_modules` copied from Windows or macOS must be re-installed; pnpm refuses to purge it without a TTY, which is what `CI=true` answers.

## 6. Environment

Create `apps/web/.env.local` (git-ignored) with the two instance pairs. Copy `.env.example` and fill the keys; never commit the file.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://nwxidylbfeciungrqdkm.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<publishable key>
NEXT_PUBLIC_FIELD_SUPABASE_URL=https://mbtrgtacikkqfyffbgbb.supabase.co
NEXT_PUBLIC_FIELD_SUPABASE_ANON_KEY=<publishable key>
NEXT_PUBLIC_FIELD_INSTANCE_ENABLED=false
```

Leave the field switch `false` until the two hosted preconditions in [supabase-instances.md](supabase-instances.md) §5 are met. The browser suites do not read this file: `playwright.config.ts` builds with placeholder settings and intercepts auth calls.

## 7. The checks, in the order CI runs them

| Command | What it proves |
|---|---|
| `pnpm format` | Biome formatting, writes fixes |
| `pnpm lint` | Biome lint and format check, the CI gate |
| `pnpm typecheck` | `tsc` over the test workspace and every package |
| `pnpm -C apps/web test` | pure unit tests (import normalisers, instance routing) |
| `pnpm db:test` | migrations applied to a throwaway Postgres, then the RLS and invariant suite |
| `pnpm -C apps/web test:e2e` | the Playwright suites against a production build with a placeholder backend |
| `pnpm test:e2e:stack` | the office journeys against a REAL local Supabase stack (Docker) |
| `pnpm service-role:scan` | no service-role key in source or built bundles |
| `pnpm activity:check` | the log and this protocol's structure rules |
| `pnpm agent:preflight` | branch, worktree and governance files before any work |

A single database test: `pnpm db:test -- -t "name"`.

## 8. Run it

```bash
pnpm -C apps/web dev      # http://localhost:3000
```

## 9. Prove the instance routing from the shell

```bash
curl -sI http://localhost:3000/app/login    | grep -i x-kiran-instance   # field
curl -sI http://localhost:3000/office/login | grep -i x-kiran-instance   # kiran-dms
curl -sI http://localhost:3000/salon/login  | grep -i x-kiran-instance   # kiran-dms
```

The header is stamped by `apps/web/proxy.ts` from the routing rule in `apps/web/lib/supabase/instances.ts`. If a route answers without it, the proxy matcher does not cover that path — that is a defect in the routing table, not a quirk to work around.

## 10. Known gaps

- `/shop` is P1-35 (Phase 1), not yet built. The routing table assigns it to `kiran-dms`; a page will be added when the slice is scheduled.
- `pnpm test:e2e:stack` requires Docker; on a host without it, `playwright.stack.config.ts` refuses to start rather than falling back to mocks.
- The field instance has no verified schema and no confirmed token trust; see [supabase-instances.md](supabase-instances.md) §5.
- `pnpm activity:check` reads `KIRAN_SENSITIVE_TERMS` from the environment and **fails** when it is empty or unset;
  set it as a repository secret (one owner-listed term per line, minimum 3 characters). The value configured on
  2026-11-24 is a placeholder pair, not a supplier list, so the gate proves that a list is configured rather than
  that the real names are blocked until MJ replaces it.
- Hosted auth on `kiran-dms` was configured on 2026-11-24: Site URL and redirect URLs point at the Railway
  generated production domain(s), sign-in codes are 6 digits, confirmations are off, passwords need 12+
  characters and Resend SMTP is present. Leaked-password protection needs a Supabase Pro plan.
- `pnpm db:test` stalls on `log-check-rulings.test.ts` in WSL (embedded Postgres host interaction); the file is unchanged from `origin/main`. The suite otherwise runs and reports: 4595 passed, 12 pre-existing failures (1 in `reverify3-attacks`, 5 in `reverify4-attacks`, 6 in `reverify5-attacks`), all caused by a probe harness defect (`ERR_MODULE_NOT_FOUND` for `@/lib` alias when spawned from `/tmp`). These 12 are not new regressions; they are tracked in the re-verification suites' owners and are unrelated to the two-instance work.