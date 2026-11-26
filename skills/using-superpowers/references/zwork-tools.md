# zwork / AutoClaw Tool Mapping

Skills speak in actions ("dispatch a subagent", "create a todo", "read a file").
On this host they resolve as follows.

| Action a skill requests | zwork equivalent |
| --- | --- |
| Find a skill | The `available_skills` list in the system prompt; `tool_search` only for capabilities missing from it |
| Read a skill | `read("skill://<skill-name>")` |
| Create a todo | `todo` with `mode: "update"` and the complete list every call |
| Dispatch a subagent | `subagent` with `tasks[]`; each child gets `agent` plus a self-contained `task` |
| Run a shell command | `exec` (PowerShell 7 on Windows; `pwsh` syntax, not bash) |
| Read / write a file | `read`, `write`, `edit`, `apply_patch` |

## Skills

Skill names are plain — there is no `plugin:` or vendor namespace to prefix.
A skill's support files are readable at `skill://<name>/<relative-path>`.

Skills load progressively: the name and description are always visible, the body
loads when the skill is invoked, and `references/` files load only when read.

## Subagents

`subagent` runs children in parallel from one `tasks[]` batch. A child sees
neither the user's message nor your conversation — only the `task` text you
write for it, plus the shared `context`. Its answer is capped at roughly a
thousand characters, so send detail to a file and keep the conclusion in the
answer.

- `agent: {kind: "temporary", ...}` for work that needs a fresh, purpose-built
  child; `{kind: "saved", agentId}` to reuse a specialist; an expert ref for
  domain ownership.
- Receipts arrive on their own. Do not poll; call `wait` only when the result
  blocks your next step.

## Task lists

`todo` replaces the whole checklist on every call. Keep one item in
`in_progress`. For plan approval before long or irreversible work, use
`mode: "propose"`.
