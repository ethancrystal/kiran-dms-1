#!/usr/bin/env pwsh
# PowerShell twin of ./review-package for Windows hosts without bash.
# Generate a review package: commit list, stat summary, and the net diff with
# extended context, written to a file the reviewer reads in one call.
# Using the recorded per-task BASE (not HEAD~1) keeps multi-commit tasks intact.
#
# Usage: pwsh -File scripts/review-package.ps1 PLAN_FILE BASE HEAD [OUTFILE]
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true, Position = 0)][string]$PlanFile,
    [Parameter(Mandatory = $true, Position = 1)][string]$Base,
    [Parameter(Mandatory = $true, Position = 2)][string]$Head,
    [Parameter(Position = 3)][string]$OutFile
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $PlanFile -PathType Leaf)) {
    [Console]::Error.WriteLine("no such plan file: $PlanFile")
    exit 2
}

& git rev-parse --verify --quiet $Base | Out-Null
if ($LASTEXITCODE -ne 0) { [Console]::Error.WriteLine("bad BASE: $Base"); exit 2 }
& git rev-parse --verify --quiet $Head | Out-Null
if ($LASTEXITCODE -ne 0) { [Console]::Error.WriteLine("bad HEAD: $Head"); exit 2 }

if (-not $OutFile) {
    $dir = & (Join-Path $PSScriptRoot 'sdd-workspace.ps1') $PlanFile
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    $base7 = (& git rev-parse --short $Base).Trim()
    $head7 = (& git rev-parse --short $Head).Trim()
    $OutFile = Join-Path $dir "review-$base7..$head7.diff"
}

$range = "$Base..$Head"
$commits = (& git log --oneline $range) -join "`n"
$stat = (& git diff --stat $range) -join "`n"
$diff = (& git diff -U10 $range) -join "`n"

$text = @"
# Review package: $range

## Commits
$commits

## Files changed
$stat

## Diff
$diff
"@

$full = [System.IO.Path]::GetFullPath($OutFile)
[System.IO.File]::WriteAllText($full, ($text.TrimStart() + "`n"), [System.Text.UTF8Encoding]::new($false))

$count = (& git rev-list --count $range).Trim()
$bytes = (Get-Item -LiteralPath $full).Length
Write-Output "wrote $OutFile`: $count commit(s), $bytes bytes"
