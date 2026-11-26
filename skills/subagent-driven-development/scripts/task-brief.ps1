#!/usr/bin/env pwsh
# PowerShell twin of ./task-brief for Windows hosts without bash.
# Extract one task's full text from a plan into a file the implementer reads
# in one call, so the task text never passes through the controller's context.
#
# Usage: pwsh -File scripts/task-brief.ps1 PLAN_FILE TASK_NUMBER [OUTFILE]
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true, Position = 0)][string]$PlanFile,
    [Parameter(Mandatory = $true, Position = 1)][string]$TaskNumber,
    [Parameter(Position = 2)][string]$OutFile
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $PlanFile -PathType Leaf)) {
    [Console]::Error.WriteLine("no such plan file: $PlanFile")
    exit 2
}
if ($TaskNumber -notmatch '^\d+$') {
    [Console]::Error.WriteLine("task number must be an integer: $TaskNumber")
    exit 2
}

if (-not $OutFile) {
    $dir = & (Join-Path $PSScriptRoot 'sdd-workspace.ps1') $PlanFile
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    $OutFile = Join-Path $dir "task-$TaskNumber-brief.md"
}

$lines = [System.IO.File]::ReadAllLines((Resolve-Path -LiteralPath $PlanFile).Path)
$kept = [System.Collections.Generic.List[string]]::new()
$inFence = $false
$inTask = $false
$headingPattern = '^#+[ \t]+Task[ \t]+' + [regex]::Escape($TaskNumber) + '([^0-9]|$)'

foreach ($line in $lines) {
    if ($line -match '^```') { $inFence = -not $inFence }
    if (-not $inFence -and $line -match '^#+[ \t]+Task[ \t]+[0-9]+') {
        $inTask = $line -match $headingPattern
    }
    if ($inTask) { $kept.Add($line) }
}

if ($kept.Count -eq 0) {
    [Console]::Error.WriteLine("task $TaskNumber not found in $PlanFile (no heading matching 'Task $TaskNumber')")
    exit 3
}

$parent = Split-Path -Parent $OutFile
if ($parent) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
$full = [System.IO.Path]::GetFullPath($OutFile)
[System.IO.File]::WriteAllText(
    $full,
    (($kept -join "`n") + "`n"),
    [System.Text.UTF8Encoding]::new($false)
)

Write-Output "wrote $OutFile`: $($kept.Count) lines"
