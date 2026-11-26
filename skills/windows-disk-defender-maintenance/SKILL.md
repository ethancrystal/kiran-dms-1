---
name: "windows-disk-defender-maintenance"
description: "Runs the Windows disk-cleanup dry-run scan (node_modules, stale worktrees, caches/build output, Downloads clutter, temp junk) plus the new-project Defender-exclusion check on moizjmj's machine, and executes approved cleanups safely. Use for \"check disk space\", \"clean up my machine\", \"reclaim space\", \"node_modules\", \"stale worktrees\", \"Defender exclusions\", or the daily maintenance routine."
---

# Windows disk + Defender maintenance

A combined routine for a Windows dev machine (used by moizjmj, account `DESKTOP-MOIZJAM\moizjmj`) that (1) finds reclaimable disk space across five categories, (2) flags new project folders that should get a Windows Defender exclusion, and (3) executes user-approved cleanups safely.

**Tools:** this skill needs real filesystem access and long-running PowerShell. Use `exec` (PowerShell 7) for every scan and deletion, `write` for the report, and `deliver_file` to hand it over. If a Desktop Commander MCP happens to be installed (`mcp__Desktop_Commander__*`, `mcp__desktop-commander__*`, or a plugin-prefixed variant), it works too. Do not mount `C:\` or the profile root through a cowork/request-directory tool — that mount fails and collides with the host's session storage. A dropped tool call does not mean the process failed: verify its effect with `Test-Path` afterward.

**PowerShell execution tips:**
- Commands with `$` variables get mangled when passed inline via `powershell -Command "..."`. For anything multi-line, write a `.ps1` (chunks of ≤30 lines), then run `pwsh -NoProfile -ExecutionPolicy Bypass -File "<path>"`.
- Run long scans as a background `exec` and read the log path it returns; do not raise a foreground timeout to cover a multi-minute scan.
- Scratch dir for scripts and intermediate results: `C:\Users\moizjmj\AppData\Local\Temp\cwscan\` (create first; exclude it from Temp-size results and Temp cleanup).

## Standing exclusions — never scan into, never suggest deleting, never suggest a Defender exclusion for, without an explicit caution flag

- `C:\Users\moizjmj\Crystal Web Solution` (exact folder — user-excluded, don't touch, don't even list). The user reiterates this often — acknowledge it and comply strictly.
- Any folder or file with "Crystal"/"Chrystal" anywhere in its name (`Crystal`, `crystal-web-solution`, `crystalwebsolution.com-main.zip`, etc.) — list with a ⚠️ caution note if found as a cleanup candidate, never include in a "safe to delete" total, never auto-suggest a Defender exclusion, never delete even under a broad approval — item-by-item confirmation only.
- `C:\cws-review` — already Defender-excluded; fine to scan for cleanup candidates, don't re-suggest excluding it.
- Windows core dirs: `C:\Windows`, `C:\Program Files\WindowsApps`, `C:\Program Files\Common Files`, `C:\ProgramData\Microsoft`.
- Claude's own app/data dirs (`AppData\Roaming\Claude`, `.claude`, `.claude-server-commander`, `C:\sessions`, `%TEMP%\claude`) and Codex's (`.codex`, `AppData\Local\OpenAI\Codex`, `.cache\codex-runtimes`). Also skip deleting `Claude Setup.exe` / `Codex Installer.exe` type files unless individually confirmed — cheap insurance against the user's "don't delete Chrome/Claude/Codex data" rule.
- Chrome's application/user-data dirs.
- `C:\mnt` (agent infra) and `C:\c` (duplicate/alias of `C:\Users` — skip to avoid double-counting).
- `C:\Users\CodexSandboxOffline` and `C:\Users\CodexSandboxOnline` entirely.

Also read `C:\Users\moizjmj\OneDrive\Attachments\Documents\Downloads\CLAUDE.md` at the start of a run for newer standing rules.

## Part 1 — Disk cleanup dry-run scan

Scan `C:\Users\moizjmj`, `C:\home\moizjmj`, `C:\home\tesla_laptops`, `C:\Users\Tesla Laptops`, and `C:\cws-review`. For Program Files, just a top-level `node_modules` check, reported as "app-owned, do not delete".

Use a manual stack-based traversal per root ([System.IO.Directory]::EnumerateDirectories, skip reparse points, per-entry try/catch) — `Get-ChildItem -Recurse` across a profile is too slow. Skip descending into: leaf `AppData`, leaf starting `OneDrive`, `.vscode-server`, `.docker`, `.claude`, `.claude-server-commander`, `.codex`, `$Recycle.Bin`, paths containing `Crystal Web Solution` or `codex-runtimes`. Note these scope decisions in the report.

1. **node_modules** — path, size (nested traversal), last-modified. Stop recursing at each `node_modules`. Split "your own projects" (safe) vs "installed apps/editors" (`.vscode`, `.antigravity-ide`, `.ScreamingFrogSEOSpider`, `.gemini`, `.zcode`, `.grok`, `.npm-global` — app-owned/tooling, lower priority).
2. **Stale git worktrees** (10+ days idle, clean) — collect `.git` dirs during the traversal; for each with a `worktrees` subfolder, resolve each `gitdir` pointer; classify: MISSING pointer (broken metadata, bytes only — prunable), OFFDRIVE (`\\wsl.localhost\...`, `/tmp`, `/home` — list separately, exclude from totals), or real worktree → check `git -C <wt> status --porcelain` (must be clean) and last commit/file activity. Never flag a main worktree.
3. **Caches & build artifacts** — npm cache (`AppData\Local\npm-cache`), pip cache (`AppData\Local\pip\Cache`), pnpm store (`~\.pnpm-store`). Build dirs named `dist`/`build`/`.next`/`target`/`.turbo` whose parent has `package.json`/`pyproject.toml`/`Cargo.toml`/`.git`; split own-project vs extension-owned.
4. **Downloads clutter** — files untouched 30+ days in `C:\home\tesla_laptops\Downloads`, `C:\Users\Tesla Laptops\Downloads`, and `C:\Users\moizjmj\OneDrive\Attachments\Documents\Downloads` (plain `C:\Users\moizjmj\Downloads` doesn't exist — it's the OneDrive one). Flag installers, "(n)" duplicate filenames, old archives.
5. **Temp/junk** — `%TEMP%` total + top ~15 items, Recycle Bin size, old `*.log` files. `C:\Windows\Temp` and `C:\Windows\Logs` are access-denied non-elevated — note it, don't treat as an error. `Get-MpPreference` exclusions also require admin on this machine ("Must be an administrator to view exclusions") — expected.

Report: `disk-cleanup-report-YYYY-MM-DD.md` in the OneDrive Downloads folder, written with the file-write tool and delivered as a file card. Include grand total (safe candidates only — app-owned listed but not counted), per-category subtotals sorted desc, scope notes, and a one-line diff vs the most recent prior `disk-cleanup-report-*.md` in that folder. **End with an explicit "nothing has been deleted" statement** and ask which items/categories to remove.

## Part 2 — Defender exclusion check

Candidate projects: one level under `C:\Users\moizjmj` and `C:\home\moizjmj`, any dir with `.git`/`package.json`/`pyproject.toml`/`Cargo.toml` within 2 levels; filter out `node_modules` at profile root and Windows special folders. Drop anything Crystal-named. Since the exclusion list can't be read non-elevated, emit the full candidate list (Add-MpPreference is idempotent). Write one `Add-MpPreference -ExclusionPath "<path>"` line per folder to `add-defender-exclusions.ps1` in the OneDrive Downloads folder (overwrite), labeled "Run as Administrator — the agent cannot run Add-MpPreference itself". **Never run Add-MpPreference yourself.** Known project also worth including: `C:\Users\moizjmj\Claude\Claude\CRM` (nested too deep for the 2-level check).

## Executing an approved cleanup — hard-won rules

**Deletion approvals:** the host's safety guard treats bulk-deletion scripts and loops (`foreach` over a target array, robocopy /MIR one-liners, even writing a cleanup .ps1) as high-risk and may block them. So: **one or two `Remove-Item -LiteralPath '<path>' -Recurse -Force -ErrorAction SilentlyContinue; Write-Output DONE-x` per call**, chained with `;`. If a deletion is denied, stop and tell the user — a denial is final for that turn; do not re-attempt it through a different tool, path, or command shape, and do not look for a creative workaround.

**Suppress output:** failed recursive deletes can spew hundreds of thousands of error lines and blow the tool-result limit. Always use `-ErrorAction SilentlyContinue` (PS) or `>nul 2>&1` (cmd), then check `Test-Path` / remaining byte-count separately.

**Interpretation of a broad "yes, clean up":** execute only regenerable categories — npm cache (`npm cache clean --force`, not raw delete), pnpm store + pip cache (raw delete is fine), own-project node_modules and build output, stale clean worktrees, %TEMP% junk (excluding `%TEMP%\claude` and the scratch dir). HOLD for item-level approval: Downloads files (personal photos/CVs/recordings live there), anything Crystal-flagged, node_modules/.next of any project modified in the last ~2 weeks (note it as "recently active"), `.npm-global` (breaks global CLIs). If the user then approves "installers + exact duplicates" in Downloads: delete installers (.exe/.msi 30+ days old) and only "(n)"-suffixed files whose exact base-named file exists with identical byte size — same-size files with different names or "(n)" files with differing sizes are NOT exact duplicates (e.g. burst-generated AI images differ per file).

**Worktrees:** `git worktree remove --force <relpath>` from the main repo, then `git worktree prune -v` (also clears MISSING-pointer metadata). Double-check the dirty list before composing the command — never remove a worktree with uncommitted changes.

**Known failure mode — other-profile ownership:** trees under `C:\home\tesla_laptops` and `C:\Users\Tesla Laptops` are owned by `DESKTOP-MOIZJAM\Tesla Laptops`. From non-elevated moizjmj, every file returns "Access is denied"; `attrib`, `icacls /grant` (exits 0 with /C /Q but silently fails), `rd`, and robocopy all do nothing. This is a real security boundary — do not try to bypass it. Generate elevated commands for the user instead: `takeown /F "<path>" /R /D Y` + `icacls "<path>" /grant moizjmj:F /T /C /Q` + `rd /s /q "<path>"`, labeled Run as Administrator. (Some Tesla-profile paths do work — the git worktree removals under `C:\Users\Tesla Laptops\Obsidian` and `my-agent` succeeded — so attempt once, verify, and only escalate on confirmed denial.) pnpm-based node_modules also contain read-only hardlinked files; on moizjmj-owned trees `attrib -R -S -H "<path>\*" /S /D` then `rd /s /q` handles them.

**Verification (always):** after deletions, one call with `Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"` for free space plus `Test-Path` on each key target. Report measured free space and per-category freed amounts; capture free space before starting when possible.

## Daily automation

Safe to run unattended (Parts 1-2 are report-only). A scheduled-task prompt must be fully self-contained: restate the exclusion list, the five categories, and the report format — a scheduled run has no memory of prior conversations.

