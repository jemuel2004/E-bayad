<#
.SYNOPSIS
    Single startup entry point for E-Bayad: MySQL -> FastAPI -> React, in
    order, each step gated on the previous one actually being ready.

.DESCRIPTION
    Reuses whatever is already healthy instead of starting duplicates:
      - If MySQL is already listening, it is reused as-is.
      - If a healthy E-Bayad backend is already on port 8000, it is reused.
      - If the frontend dev server is already responding, it is reused.
    Only starts what isn't already running, and only ever starts each piece
    once per invocation. Uses one small state file (.ebayad-run/state.json)
    so stop-ebayad.ps1 can later stop exactly what THIS script started,
    without touching unrelated MySQL/Python/Node processes.

.PARAMETER Prod
    Starts the backend without --reload (stable, production-style process
    instead of the auto-reloading dev server).

.EXAMPLE
    .\start-ebayad.ps1
    .\start-ebayad.ps1 -Prod
#>
param(
    [switch]$Prod
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $RepoRoot "backend"
$FrontendDir = Join-Path $RepoRoot "frontend"
$RunDir = Join-Path $RepoRoot ".ebayad-run"
$StateFile = Join-Path $RunDir "state.json"
$BackendLog = Join-Path $RunDir "backend.log"
$FrontendLog = Join-Path $RunDir "frontend.log"

New-Item -ItemType Directory -Force -Path $RunDir | Out-Null

function Write-Step($message) { Write-Host "`n==> $message" -ForegroundColor Cyan }
function Write-Ok($message) { Write-Host "    OK: $message" -ForegroundColor Green }
function Write-Fail($message) { Write-Host "    FAILED: $message" -ForegroundColor Red }

function Test-TcpPort([string]$HostName, [int]$Port, [int]$TimeoutMs = 800) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $task = $client.ConnectAsync($HostName, $Port)
        if ($task.Wait($TimeoutMs) -and $client.Connected) { return $true }
        return $false
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Wait-ForCondition([scriptblock]$Check, [int]$Attempts, [int]$DelaySeconds, [string]$What) {
    for ($i = 1; $i -le $Attempts; $i++) {
        if (& $Check) { return $true }
        Write-Host "    Waiting for $What... ($i/$Attempts)"
        if ($i -lt $Attempts) { Start-Sleep -Seconds $DelaySeconds }
    }
    return $false
}

# Load prior run state (if any) so we know which PIDs, if any, this project
# previously started and might still legitimately own.
$state = @{ mysqlStartedByScript = $false; backendPid = $null; frontendPid = $null }
if (Test-Path $StateFile) {
    try {
        $loaded = Get-Content $StateFile -Raw | ConvertFrom-Json
        if ($loaded.mysqlStartedByScript) { $state.mysqlStartedByScript = $true }
        if ($loaded.backendPid) { $state.backendPid = $loaded.backendPid }
        if ($loaded.frontendPid) { $state.frontendPid = $loaded.frontendPid }
    } catch {}
}

function Save-State {
    ($state | ConvertTo-Json) | Set-Content -Path $StateFile -Encoding utf8
}

# ---------------------------------------------------------------------------
# Step 1: MySQL (XAMPP)
# ---------------------------------------------------------------------------
Write-Step "Checking MySQL"

# DATABASE_URL is read from backend/.env - the one place DB config lives.
# We only parse host/port out of it here for a raw TCP readiness check;
# actual credential/database verification happens through the app's own
# SQLAlchemy engine in Step 1b, not re-implemented here.
$envPath = Join-Path $BackendDir ".env"
if (-not (Test-Path $envPath)) {
    Write-Fail "backend/.env not found. Copy backend/.env.example to backend/.env first."
    exit 1
}
$databaseUrlLine = Get-Content $envPath | Where-Object { $_ -match '^DATABASE_URL=' }
if (-not $databaseUrlLine) {
    Write-Fail "DATABASE_URL is not set in backend/.env."
    exit 1
}
if ($databaseUrlLine -notmatch '@([^:/]+):(\d+)/') {
    Write-Fail "Could not parse host/port out of DATABASE_URL in backend/.env."
    exit 1
}
$dbHost = $Matches[1]
$dbPort = [int]$Matches[2]

if (Test-TcpPort -HostName $dbHost -Port $dbPort) {
    Write-Ok "MySQL is already listening on ${dbHost}:${dbPort} - reusing it."
} else {
    $mysqlStartBat = "C:\xampp\mysql_start.bat"
    if (-not (Test-Path $mysqlStartBat)) {
        Write-Fail "MySQL is not running and $mysqlStartBat was not found. Start MySQL manually (e.g. via XAMPP Control Panel) and re-run this script."
        exit 1
    }
    Write-Host "    MySQL is not running. Starting it via $mysqlStartBat ..."
    Start-Process -FilePath $mysqlStartBat -WindowStyle Hidden
    $state.mysqlStartedByScript = $true
    Save-State

    $ready = Wait-ForCondition -Check { Test-TcpPort -HostName $dbHost -Port $dbPort } -Attempts 5 -DelaySeconds 2 -What "MySQL to accept connections"
    if (-not $ready) {
        Write-Fail "MySQL did not start within the expected time. Check XAMPP's MySQL error log (C:\xampp\mysql\data\*.err) and try starting it manually."
        exit 1
    }
    Write-Ok "MySQL is now accepting connections on ${dbHost}:${dbPort}."
}

# ---------------------------------------------------------------------------
# Step 1b: verify the actual database + credentials (not just the TCP port)
# ---------------------------------------------------------------------------
Write-Step "Verifying database connectivity and credentials"
$venvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
if (-not (Test-Path $venvPython)) {
    Write-Fail "backend/.venv not found. Create it and install requirements.txt first."
    exit 1
}

# Written to a temp .py file rather than passed via `python -c "..."` -
# multi-line strings with embedded quotes get mangled by Windows/PowerShell
# argument marshalling when passed inline on the command line.
$checkScriptPath = Join-Path $RunDir "check_db.py"
@'
import sys
sys.path.insert(0, ".")
from sqlalchemy import text
from app.core.database import engine
try:
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
    print("DB_OK")
except Exception as exc:
    print("DB_FAIL: " + str(exc))
    sys.exit(1)
'@ | Set-Content -Path $checkScriptPath -Encoding ascii

Push-Location $BackendDir
$checkResult = & $venvPython $checkScriptPath 2>&1
$checkExitCode = $LASTEXITCODE
Pop-Location

if ($checkExitCode -ne 0) {
    Write-Fail "Backend could not connect using the credentials/database in backend/.env:"
    Write-Host "    $checkResult"
    Write-Host "    Confirm the ebayad database exists in phpMyAdmin and DATABASE_URL matches your XAMPP MySQL username/password."
    exit 1
}
Write-Ok "Backend can authenticate and the configured database is reachable."

# ---------------------------------------------------------------------------
# Step 1c: bring the database schema up to date (alembic upgrade head)
# ---------------------------------------------------------------------------
# Idempotent: does nothing when already current. Without it, a database
# imported from an older SQL dump is missing newer tables (messaging,
# online rent payments, site settings) and those pages fail.
Write-Step "Applying database migrations"
Push-Location $BackendDir
# Alembic logs to stderr; "Continue" keeps PowerShell from treating that
# progress output as an error. Success is judged by the exit code alone.
$previousPreference = $ErrorActionPreference
$ErrorActionPreference = "Continue"
& $venvPython -m alembic upgrade head 2>&1 | ForEach-Object { Write-Host "    $_" }
$migrateExitCode = $LASTEXITCODE
$ErrorActionPreference = $previousPreference
Pop-Location

if ($migrateExitCode -ne 0) {
    Write-Fail "Database migrations failed (see the messages above). Fix the error, then re-run this script."
    exit 1
}
Write-Ok "Database schema is up to date."

# ---------------------------------------------------------------------------
# Step 2: FastAPI backend
# ---------------------------------------------------------------------------
Write-Step "Checking backend (port 8000)"

function Test-HealthyEbayadBackend {
    try {
        $resp = Invoke-WebRequest -Uri "http://127.0.0.1:8000/openapi.json" -TimeoutSec 3 -UseBasicParsing
        $body = $resp.Content | ConvertFrom-Json
        return $body.info.title -eq "E-Bayad API"
    } catch {
        return $false
    }
}

$reuseBackend = $false
if (Test-TcpPort -HostName "127.0.0.1" -Port 8000) {
    if (Test-HealthyEbayadBackend) {
        Write-Ok "A healthy E-Bayad backend is already running on port 8000 - reusing it."
        $reuseBackend = $true
    } else {
        Write-Fail "Port 8000 is occupied by something that is not the E-Bayad backend. Free the port (or stop the other process) and re-run this script. Not changing ports automatically."
        exit 1
    }
}

if (-not $reuseBackend) {
    $reloadFlag = if ($Prod) { @() } else { @("--reload") }
    $uvicornArgs = @("-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000") + $reloadFlag
    Write-Host "    Starting backend: python $($uvicornArgs -join ' ')"

    $proc = Start-Process -FilePath $venvPython -ArgumentList $uvicornArgs -WorkingDirectory $BackendDir `
        -WindowStyle Hidden -PassThru -RedirectStandardOutput $BackendLog -RedirectStandardError "$BackendLog.err"
    $state.backendPid = $proc.Id
    Save-State

    $apiReady = Wait-ForCondition -Check {
        try { (Invoke-WebRequest -Uri "http://127.0.0.1:8000/health" -TimeoutSec 3 -UseBasicParsing).StatusCode -eq 200 }
        catch { $false }
    } -Attempts 5 -DelaySeconds 2 -What "the API to respond"

    if (-not $apiReady) {
        Write-Fail "Backend did not become healthy. Check $BackendLog and $BackendLog.err"
        exit 1
    }

    $dbReady = Wait-ForCondition -Check {
        try { (Invoke-WebRequest -Uri "http://127.0.0.1:8000/health/ready" -TimeoutSec 3 -UseBasicParsing).StatusCode -eq 200 }
        catch { $false }
    } -Attempts 5 -DelaySeconds 2 -What "the API's database readiness check"

    if (-not $dbReady) {
        Write-Fail "Backend is up but /health/ready still reports the database as unavailable. Check $BackendLog"
        exit 1
    }
    Write-Ok "Backend is healthy (PID $($proc.Id)) and the database is ready."
}

# ---------------------------------------------------------------------------
# Step 3: React frontend
# ---------------------------------------------------------------------------
Write-Step "Checking frontend (port 5173)"

function Test-FrontendResponding {
    try {
        $resp = Invoke-WebRequest -Uri "http://localhost:5173/" -TimeoutSec 3 -UseBasicParsing
        return $resp.StatusCode -eq 200
    } catch {
        return $false
    }
}

if (Test-FrontendResponding) {
    Write-Ok "Frontend is already running on port 5173 - reusing it."
} else {
    Write-Host "    Starting frontend: npm run dev"
    $npmCmd = (Get-Command npm.cmd -ErrorAction SilentlyContinue)
    if (-not $npmCmd) { $npmCmd = (Get-Command npm -ErrorAction Stop) }

    $proc = Start-Process -FilePath $npmCmd.Source -ArgumentList @("run", "dev") -WorkingDirectory $FrontendDir `
        -WindowStyle Hidden -PassThru -RedirectStandardOutput $FrontendLog -RedirectStandardError "$FrontendLog.err"
    $state.frontendPid = $proc.Id
    Save-State

    $feReady = Wait-ForCondition -Check { Test-FrontendResponding } -Attempts 8 -DelaySeconds 2 -What "the frontend dev server"
    if (-not $feReady) {
        Write-Fail "Frontend did not become ready. Check $FrontendLog and $FrontendLog.err"
        exit 1
    }
    Write-Ok "Frontend is up (PID $($proc.Id))."
}

Write-Host "`nE-Bayad is ready:" -ForegroundColor Cyan
Write-Host "  Frontend:        http://localhost:5173"
Write-Host "  Backend API:     http://127.0.0.1:8000"
Write-Host "  API docs:        http://127.0.0.1:8000/docs"
Write-Host "  Liveness:        http://127.0.0.1:8000/health"
Write-Host "  Readiness (DB):  http://127.0.0.1:8000/health/ready"
Write-Host "`nRun stop-ebayad.ps1 to stop only what this script started.`n"
