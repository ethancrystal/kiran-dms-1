#!/usr/bin/env pwsh
# PowerShell twin of ./sdd-workspace for Windows hosts without bash.
# Resolve and ensure the working-tree directory SDD uses for one plan's
# short-lived artifacts. Prints the plan directory's absolute path.
#
# Usage: pwsh -File scripts/sdd-workspace.ps1 PLAN_FILE
[CmdletBinding()]
param([Parameter(Mandatory = $true, Position = 0)][string]$PlanFile)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $PlanFile -PathType Leaf)) {
    [Console]::Error.WriteLine("no such plan file: $PlanFile")
    exit 2
}

$slug = [System.IO.Path]::GetFileNameWithoutExtension($PlanFile)
if ([string]::IsNullOrWhiteSpace($slug) -or $slug -eq '.' -or $slug -eq '..') {
    [Console]::Error.WriteLine("cannot derive a workspace name from: $PlanFile")
    exit 2
}

$root = (& git rev-parse --show-toplevel 2>$null)
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($root)) {
    [Console]::Error.WriteLine('not inside a git working tree')
    exit 2
}

$base = Join-Path $root '.superpowers/sdd'
$dir = Join-Path $base $slug
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Set-Content -LiteralPath (Join-Path $base '.gitignore') -Value '*' -NoNewline

Write-Output (Resolve-Path -LiteralPath $dir).Path
