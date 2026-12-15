<#
.SYNOPSIS
    Launch the DS_AITA_Lab Local Kanban & AI Evaluation Dashboard.

.DESCRIPTION
    Checks whether http://127.0.0.1:<Port>/api/health is already running.
    If not, starts Tools/PM_Dispatch/serve_board.py detached in the background
    using an available Python 3 interpreter, waits until /api/health responds,
    and opens the dashboard in the default web browser (unless -NoBrowser is set).
#>
[CmdletBinding()]
param(
    [int]$Port = 8765,
    [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$serverScript = Join-Path $scriptDir 'serve_board.py'
$baseUrl = "http://127.0.0.1:$Port"
$healthUrl = "$baseUrl/api/health"

if (-not (Test-Path $serverScript)) {
    throw "Server script not found: $serverScript"
}

function Test-BoardHealth {
    param([string]$Url)
    try {
        $resp = Invoke-RestMethod -Uri $Url -Method Get -TimeoutSec 2 -ErrorAction Stop
        if ($resp -and $resp.status -eq 'ok') {
            return $true
        }
    } catch {
        return $false
    }
    return $false
}

function Resolve-PythonCommand {
    # 1. Try 'python' on PATH (verify it actually runs Python 3, not a broken Store alias)
    $pyCmd = Get-Command python -ErrorAction SilentlyContinue
    if ($pyCmd -and $pyCmd.Source) {
        try {
            $ver = & $pyCmd.Source --version 2>&1
            if ($LASTEXITCODE -eq 0 -and ($ver -match 'Python 3\.')) {
                return @{ FilePath = $pyCmd.Source; PrefixArgs = @() }
            }
        } catch {
            # Continue to fallback
        }
    }

    # 2. Try Windows Python launcher 'py -3'
    $pyLauncher = Get-Command py -ErrorAction SilentlyContinue
    if ($pyLauncher -and $pyLauncher.Source) {
        try {
            $ver = & $pyLauncher.Source -3 --version 2>&1
            if ($LASTEXITCODE -eq 0 -and ($ver -match 'Python 3\.')) {
                return @{ FilePath = $pyLauncher.Source; PrefixArgs = @('-3') }
            }
        } catch {
            # Continue to fallback
        }
    }

    # 3. Try local uv / user-installed Python 3.12
    $localPy = Join-Path $env:USERPROFILE '.local\bin\python3.12.exe'
    if (Test-Path $localPy) {
        try {
            $ver = & $localPy --version 2>&1
            if ($LASTEXITCODE -eq 0 -and ($ver -match 'Python 3\.')) {
                return @{ FilePath = $localPy; PrefixArgs = @() }
            }
        } catch {
            # Fall through
        }
    }

    throw "No working Python 3 interpreter found (checked 'python', 'py -3', and '$localPy')."
}

$alreadyRunning = Test-BoardHealth -Url $healthUrl

if ($alreadyRunning) {
    Write-Host "[DS_AITA_Lab] Dashboard server is already running at $baseUrl" -ForegroundColor Green
} else {
    $pythonInfo = Resolve-PythonCommand
    $argList = @()
    $argList += $pythonInfo.PrefixArgs
    $argList += @("`"$serverScript`"", '--port', "$Port")

    Write-Host "[DS_AITA_Lab] Starting dashboard server on port $Port using $($pythonInfo.FilePath)..." -ForegroundColor Cyan
    $proc = Start-Process -FilePath $pythonInfo.FilePath `
        -ArgumentList $argList `
        -WorkingDirectory $scriptDir `
        -WindowStyle Hidden `
        -PassThru

    $ready = $false
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Milliseconds 350
        if (Test-BoardHealth -Url $healthUrl) {
            $ready = $true
            break
        }
        if ($proc.HasExited) {
            throw "Dashboard server process exited prematurely with code $($proc.ExitCode)."
        }
    }

    if (-not $ready) {
        throw "Dashboard server did not become healthy at $healthUrl within timeout."
    }

    Write-Host "[DS_AITA_Lab] Dashboard server ready (PID: $($proc.Id)) at $baseUrl" -ForegroundColor Green
}

if (-not $NoBrowser) {
    Write-Host "[DS_AITA_Lab] Opening $baseUrl in default browser..." -ForegroundColor Cyan
    Start-Process $baseUrl
}
