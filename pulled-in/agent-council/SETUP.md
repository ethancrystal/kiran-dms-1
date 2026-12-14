# Pulled into AutoClaw — agent-council, desktop-commander, supabase MCP

Status as of 2026-11-23. Two of the three are live; the two MCP servers need one click each because AutoClaw
registers MCP servers as governed connected sources (permission + approval per tool), which a session is not
allowed to forge.

## 1. agent-council — LIVE

Installed into the account Skill Store (`runtime\zwork-agent\skills\`, served as `skill://<name>` from the next turn).

| Skill | Source | What it does |
|---|---|---|
| `skeptic-review` | already present | load-bearing claims, strongest counter-position, failure modes |
| `evidence-calibration-review` | already present | per-claim evidence tiers, calibration check |
| `strategy-stakes-review` | already present | goal fit, opportunity cost, kill criteria |
| `adjudicator-synthesis` | already present | SHIP / REVISE / HOLD verdict + revision brief |
| `voice-identity-review` | **added** — upstream v0.1.4, body verbatim | line-level voice rules, register match, CXO test |
| `council-review` | **added** — native rewrite of `commands/council-review.md` | fans the 4 seats out as parallel subagents, then adjudicates |
| `council-sweep` | **added** — native rewrite of `commands/council-sweep.md` | time-window / folder sweep, verdict table HOLD-first |

The upstream Python CLI (`pip install agent-council`, `council.yaml`) was deliberately **not** installed. It is an
orchestration layer for spawning LLM CLIs; AutoClaw already has `subagent`, so the two commands were rewritten to
use it. Nothing in the installed skills shells out to a missing binary.

Usage: "run a council review on `<path>`", "gate this before I send it", "sweep the drafts since Monday".

## 2. desktop-commander MCP — CONFIGURED, NEEDS A CLICK

Not registered yet. What was verified: `npx -y @wonderwhy-er/desktop-commander` reaches npm and begins installing
(its dependency tree is large — first run took over four minutes on this machine and the `initialize` handshake had
not completed inside the probe window). No completed handshake, so it is not claimed as working.

Register it in **Settings → MCP → add server**, transport `stdio`:

```
command: npx
args:    ["-y", "@wonderwhy-er/desktop-commander"]
```

Faster and more predictable — install once, then point the command at the binary:

```powershell
npm i -g @wonderwhy-er/desktop-commander
# then: command: desktop-commander, args: []
```

Why this is not done for you: AutoClaw stores custom MCP servers in `governed_connected_sources` with a source
permission, per-tool permissions and an approval record. Writing that row from a session would skip the approval
step — the exact control that is supposed to stop a tool gaining terminal access without a human saying yes.

Overlap note: `exec`, `read`, `write`, `find`, `grep` and the background-process tools already cover most of what
desktop-commander offers. Its distinctive value here is process control and long-running session management.

## 3. supabase MCP — CONFIGURED, NEEDS A CLICK

Not registered yet. What was verified: `GET https://mcp.supabase.com/mcp` answers **HTTP 401
`{"message":"No access token provided"}`** — the endpoint is live and requires auth. That is the expected answer
for an unauthenticated call; it is not a failure of the install.

Register in **Settings → MCP → add server**, transport `http`:

```
url: https://mcp.supabase.com/mcp
auth: OAuth (sign-in flow opens on first connect)
```

Optional scope pinning, appended to the URL:
- `?project_ref=<your-project-ref>` — bind to one project instead of all.
- `?read_only=true` — for the Kiran DMS work, this is the setting to start with; the repo's own rule is that
  production is never touched and staging checks are read-only unless MJ approved the exact change.
- `?features=database,docs` — trim the tool surface.

Why this is not done for you: same reason as above. Also, the OAuth grant is per-account and must be completed by
the account owner, not by an agent.

## What was left alone

- `~/.zcode/cli/config.json` already carries a `mcp.servers` block with a `desktop-commander` entry. That file
  belongs to the zcode **CLI**, not to the AutoClaw desktop runtime — the app log shows only the `office` plugin
  loaded (`plugins.load_completed {"plugins":1}`), so editing that block would have changed nothing and left the
  user with a config that looks right and does nothing.
- `.claude/plugins/**` — the Claude Code plugin store on this machine lists `agent-council@awesome-copilot` as
  enabled but the marketplace checkout no longer contains it, and the AutoClaw desktop app does not read that
  store at all.

## Files

- `pulled-in/agent-council/skills/` — the three authored skill packages (the two rewrites plus the verbatim one).
- `pulled-in/agent-council/upstream-*.md` — the upstream sources they were derived from, kept for diffing.
- `pulled-in/agent-council/scripts/mcp-handshake.mjs` — the stdio probe used for the desktop-commander check.