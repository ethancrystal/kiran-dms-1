---
name: repo-prune-and-save
description: Ensure no uncommitted or untracked work is lost and prune repository of temporary artifacts before merges.
---

## Skill Overview
This skill performs a safe cleanup and preservation workflow before merging PRs. It:
1. Detects any uncommitted changes.
2. Commits staged documentation work.
3. Commits newly created real work files (e.g., `.sql`, `.ts`, `.test.ts`).
4. Prunes temporary artifacts such as `.swarm/`, `scratch/`, `.playwright-cli/`, and generated docs.
5. Verifies the repository is clean.

## Execution Steps
```yaml
steps:
  - title: Detect uncommitted changes
    command: "git status --porcelain"
    note: "If any lines are returned, there are staged or unstaged changes."
  - title: Commit staged documentation work
    command: |
      if git diff --cached --quiet; then echo "No staged changes"; else
        git commit -m "chore: save staged documentation work";
      fi
    note: "Only commits if there are staged changes."
  - title: Commit untracked real work files
    command: |
      untracked=$(git ls-files --others --exclude-standard | grep -E '\\.(sql|ts|test)$$' || true)
      if [ -n "$untracked" ]; then
        git add $untracked && git commit -m "feat: add newly created work files"
      fi
    note: "Targets actual code / migration files, not temporary artifacts."
  - title: Prune temporary artifacts
    command: |
      rm -rf .swarm/ scratch/ .playwright-cli/ docs/log/ docs/reports/ || true
    note: "Removes generated artifacts that should not be part of the main codebase."
  - title: Verify repository cleanliness
    command: "git status --porcelain"
    note: "Should return empty output indicating a clean repo."
```

## Usage
Run this skill from the repository root using the Antigravity skill runner, or invoke it via `invoke_subagent` with the role `Repo Pruning Agent`.
