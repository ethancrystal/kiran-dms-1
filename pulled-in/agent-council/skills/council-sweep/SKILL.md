---
name: council-sweep
description: "Use for a periodic quality pass over many artifacts at once - find text files changed in a time window or sitting in a given folder, run council-review on each, and report a verdict table grouped HOLD first so blockers surface before the writing that already passed. Trigger on 'council sweep', 'sweep the drafts', 'what is blocked this week', 'gate everything I wrote since Monday'."
---

## Purpose

Batch mode for the agent-council gate. Where `council-review` judges one artifact, a sweep answers: *of everything that moved in this window, what is not shippable?*

The output is a triage table, not five essays. The reader is deciding what to fix next, so the blockers come first.

This replaces upstream `commands/council-sweep.md`, which walked `council.yaml#watch.paths`. Here the scope is explicit — a folder and a time window you state — so the sweep can never quietly wander into files the user did not mean to include.

## When to use / when not to

**Use it for:** a weekly gate over a drafts folder; checking everything written since a date before a publish run; re-checking a directory after a round of edits.

**Do not use it for:** a single artifact (use `council-review`), binaries or images, someone else's corpus, or a whole repository — a sweep is 5 model calls per artifact and a repo-scale sweep is not a sweep, it is a budget incident.

## Method

### Step 1 — Fix the scope before spending anything
Resolve three things and state them back in one line before dispatching:

- **root** — one directory (default: the current workspace's drafts folder if one is obvious, otherwise ask).
- **window** — default 24 hours; accept "since Monday", "last 3 days", explicit dates.
- **cap** — hard limit on artifacts, default **8**. Beyond that, sort by modification time, take the newest 8, and name what was skipped.

Listing candidates is cheap; running the council is not. Do the listing first, show the count, and get a go-ahead if the count is above the cap or above ~5.

### Step 2 — List candidates, exclude non-artifacts
Select text artifacts only — `.md`, `.mdx`, `.txt`, `.html`, prose in `.docx` converted to text. Exclude:

- anything under `.git`, `node_modules`, `vendor`, `.zwork`, `dist`, `build`, `derived`;
- lockfiles, configs, generated reports, changelogs, logs, transcripts;
- files whose content is mostly code or tables rather than prose;
- empty or near-empty files (under ~80 words of prose) — a stub has nothing to gate.

Prefer a scripted listing (`find`/`Get-ChildItem` with a modification-time filter) over eyeballing a directory tree, so the candidate set is reproducible and the window is honest.

### Step 3 — Run the gate per artifact
Run `council-review` on each candidate. Sequentially is fine and easier to reason about; if you batch, keep each artifact's seats together and its round 1 blind across seats.

Per artifact, record: path, verdict, deciding seat, one-line reason, and any INCOMPLETE seats. Do not paste full critiques into the summary — they live in the per-artifact result.

### Step 4 — Report as triage

```
Sweep: <root> · window <X> · <N> artifacts gated, <M> skipped (cap / non-text / stub)
SHIP=<n> · REVISE=<n> · HOLD=<n> · INCOMPLETE=<n>

HOLD
- <path> — <one-line reason> (<seat>)

REVISE
- <path> — <one-line reason> (<seat>)

INCOMPLETE
- <path> — <seat missing / child failed>

SHIP
- <path> — passing, with concerns: <one line, if any>

Skipped: <paths, one line each, with the reason>
```

Rules on the output:
- **HOLD first, then REVISE, then INCOMPLETE, then SHIP.** The list is a work queue, not a trophy shelf.
- Every line names the seat that produced the verdict. A verdict without a seat is the orchestrator's guess.
- Skipped files are named, not silently dropped. "I gated 5 of 12" with no list of the other 7 is a false picture of coverage.
- If a whole sweep's worth of artifacts land on the same finding (e.g. every draft has the same banned phrase), say that once at the end as a systemic note instead of repeating it per row.

### Step 5 — Next action
Close with the single highest-leverage next move — usually "fix the two HOLDs first; the REVISEs share one cause" — and offer to open one of them with `council-review` for the full brief.

## Guardrails

- **Scope stated, then spent.** Never start the council on a candidate list the user has not seen when the count is above the cap.
- **Cap is a promise.** If the cap trims the list, say which files were trimmed and offer a second pass rather than quietly extending.
- **No cross-contamination.** Each artifact's council is independent; an earlier HOLD must not bias a later artifact's round 1.
- **Sweeps do not edit.** The sweep reports. Fixes happen in a separate pass, after the owner has seen the table.
- **Time windows use real timestamps.** Take modification times from the filesystem, never from your memory of when something was "probably" written.