<#
.SYNOPSIS
    Stops only the backend, frontend, and (if this project started it) MySQL
    processes that start-ebayad.ps1 recorded - never unrelated Python,
    Node.js, or database processes.
#>

$ErrorActionPreference = "Continue"
$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$StateFile = Join-Path $RepoRoot ".ebayad-run\state.json"

function Write-Step($message) { Write-Host "`n==> $message" -ForegroundColor Cyan }

if (-not (Test-Path $StateFile)) {
    Write-Host "No .ebayad-run/state.json found - nothing recorded as started by start-ebayad.ps1."
    exit 0
}

$state = Get-Content $StateFile -Raw | ConvertFrom-Json

# uvicorn --reload spawns a child worker process, and npm run dev spawns a
# cmd.exe -> node.exe chain - the recorded PID is only the top of that tree.
# Killing just the recorded PID leaves the actual listening child running,
# so this walks the whole tree and stops every descendant too.
function Get-DescendantProcessIds([int]$ParentId) {
    $result = @()
    $children = Get-CimInstance Win32_Process -Filter "ParentProcessId=$ParentId" -ErrorAction SilentlyContinue
    foreach ($child in $children) {
        $result += $child.ProcessId
        $result += Get-DescendantProcessIds -ParentId $child.ProcessId
    }
    return $result
}

function Stop-TrackedProcess([Nullable[int]]$ProcessId, [string]$Label) {
    if (-not $ProcessId) {
        Write-Host "    ${Label}: not started by this script, skipping."
        return
    }
    $proc = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
    if (-not $proc) {
        Write-Host "    ${Label}: recorded PID $ProcessId is no longer running."
        return
    }

    $allIds = @($ProcessId) + (Get-DescendantProcessIds -ParentId $ProcessId)
    foreach ($id in $allIds) {
        try {
            Stop-Process -Id $id -Force -ErrorAction Stop
            Write-Host "    ${Label}: stopped PID $id." -ForegroundColor Green
        } catch {
            # Already gone by the time we got to it - not an error.
        }
    }
}

Write-Step "Stopping frontend"
Stop-TrackedProcess -ProcessId $state.frontendPid -Label "Frontend"

Write-Step "Stopping backend"
Stop-TrackedProcess -ProcessId $state.backendPid -Label "Backend"

Write-Step "Stopping MySQL"
if ($state.mysqlStartedByScript) {
    # XAMPP's own mysql_stop.bat internally launches a nested "start" window
    # that does not reliably signal completion back to Start-Process -Wait
    # in this environment, so it is not used here - mysqld.exe is targeted
    # directly instead, which is fast and unambiguous.
    $mysqldProcs = Get-Process -Name "mysqld" -ErrorAction SilentlyContinue
    if ($mysqldProcs) {
        $mysqldProcs | Stop-Process -Force
        Write-Host "    MySQL: stopped mysqld.exe (PID(s): $($mysqldProcs.Id -join ', '))." -ForegroundColor Green
    } else {
        Write-Host "    MySQL: mysqld.exe was not running (already stopped)."
    }
} else {
    Write-Host "    MySQL: was already running before start-ebayad.ps1 ran (not started by this project) - leaving it running."
}

# Clear the state file so a future run doesn't try to reuse stale PIDs.
Remove-Item $StateFile -ErrorAction SilentlyContinue
Write-Host "`nDone.`n"
