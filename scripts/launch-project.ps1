Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
. "$PSScriptRoot\connection-config.ps1"

$LogDir = Join-Path $Root "logs"
$LogPath = Join-Path $LogDir "startup.log"

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
Start-Transcript -Path $LogPath -Append | Out-Null

function Test-Url {
  param([Parameter(Mandatory = $true)][string]$Url)

  try {
    Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 2 | Out-Null
    return $true
  } catch {
    return $false
  }
}

function Wait-Url {
  param(
    [Parameter(Mandatory = $true)][string]$Url,
    [int]$TimeoutSeconds = 30
  )

  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    if (Test-Url -Url $Url) {
      return $true
    }
    Start-Sleep -Seconds 1
  }

  return $false
}

function Get-ListeningProcessId {
  param([Parameter(Mandatory = $true)][int]$Port)

  $connection = Get-NetTCPConnection -LocalPort $Port -ErrorAction SilentlyContinue |
    Where-Object { $_.State -eq "Listen" } |
    Select-Object -First 1
  if ($null -eq $connection) {
    return $null
  }
  return [int]$connection.OwningProcess
}

function Stop-FrontendIfApiMismatch {
  param(
    [Parameter(Mandatory = $true)][string]$FrontendUrl,
    [Parameter(Mandatory = $true)][string]$ExpectedApiUrl,
    [Parameter(Mandatory = $true)][int]$FrontendPort
  )

  if (-not (Test-Url -Url $FrontendUrl)) {
    return
  }

  $expected = $ExpectedApiUrl.TrimEnd("/")
  $moduleUrl = $FrontendUrl.TrimEnd("/") + "/src/App.tsx"

  try {
    $module = (Invoke-WebRequest -UseBasicParsing -Uri $moduleUrl -TimeoutSec 3).Content
    $matchesExpectedApi = $module -like "*$expected*"
    if ($matchesExpectedApi) {
      return
    }
  } catch {
    return
  }

  $frontendProcessId = Get-ListeningProcessId -Port $FrontendPort
  if ($null -eq $frontendProcessId) {
    return
  }

  Write-Host "[frontend] Existing frontend may be using a stale API address. Restarting port $FrontendPort..."
  Stop-Process -Id $frontendProcessId -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 1
}

function Start-LocalBackend {
  param([Parameter(Mandatory = $true)][int]$Port)

  $apiUrl = "http://127.0.0.1:$Port"
  if (Test-Url -Url "$apiUrl/health") {
    Write-Host "[backend] Local backend already healthy at $apiUrl"
    return
  }

  Write-Host "[backend] Starting local backend at $apiUrl..."
  $backendPath = Join-Path $Root "backend_export\backend.py"
  $env:FF_HOST = "127.0.0.1"
  $env:FF_PORT = [string]$Port
  Start-Process -FilePath "python.exe" -ArgumentList @(
    $backendPath
  ) -WorkingDirectory $Root -WindowStyle Hidden
}

function Start-RemoteBackend {
  Write-Host "[backend] Starting remote backend and SSH tunnel..."
  & "$Root\scripts\start-remote-backend.ps1"
  & "$Root\scripts\start-tunnel.ps1"
}

function Ensure-FrontendDependencies {
  $frontendDir = Join-Path $Root "frontend"
  $nodeModulesDir = Join-Path $frontendDir "node_modules"

  if (Test-Path -LiteralPath $nodeModulesDir) {
    return
  }

  Write-Host "[frontend] node_modules not found, running npm install..."
  Push-Location $frontendDir
  try {
    npm install
  } finally {
    Pop-Location
  }
}

Write-Host ""
Write-Host "== Competition project launcher =="
Write-Host ""
Write-Host "Log file: $LogPath"
Write-Host ""

$Config = Get-ConnectionConfig -Root $Root -PromptIfMissing
if ($null -eq $Config) {
  throw "Unable to load connection config."
}

$frontendPort = [int]$Config.frontendPort
$frontendUrl = "http://127.0.0.1:$frontendPort/"

if ($Config.mode -eq "remote") {
  Write-Host "[mode] Remote SSH backend"
  Start-RemoteBackend
  $apiUrl = "http://127.0.0.1:$([int]$Config.localTunnelPort)"
} else {
  Write-Host "[mode] Local backend"
  Start-LocalBackend -Port ([int]$Config.localBackendPort)
  $apiUrl = "http://127.0.0.1:$([int]$Config.localBackendPort)"
}

$env:VITE_API_BASE_URL = $apiUrl
$env:VITE_DEV_API_PROXY_TARGET = $apiUrl

Write-Host ""
Write-Host "[api] Frontend will use $apiUrl"
Ensure-FrontendDependencies
Stop-FrontendIfApiMismatch -FrontendUrl $frontendUrl -ExpectedApiUrl $apiUrl -FrontendPort $frontendPort

if (Test-Url -Url $frontendUrl) {
  Write-Host "[frontend] Already running at $frontendUrl"
} else {
  Write-Host "[frontend] Starting frontend dev server..."
  Start-Process -FilePath "powershell.exe" -ArgumentList @(
    "-NoExit",
    "-ExecutionPolicy", "Bypass",
    "-Command", "cd '$Root\frontend'; `$env:VITE_API_BASE_URL='$apiUrl'; `$env:VITE_DEV_API_PROXY_TARGET='$apiUrl'; npm run dev -- --host 127.0.0.1 --port $frontendPort"
  ) -WindowStyle Normal
}

Write-Host ""
Write-Host "[wait] Waiting for frontend..."
if (Wait-Url -Url $frontendUrl -TimeoutSeconds 60) {
  Start-Process $frontendUrl
  Write-Host "Project is ready: $frontendUrl"
  Clear-SshAskPassSecrets
  Stop-Transcript | Out-Null
  exit 0
}

Clear-SshAskPassSecrets
throw "Frontend did not become ready within 60 seconds."
