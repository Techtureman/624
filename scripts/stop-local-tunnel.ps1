Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
. "$PSScriptRoot\connection-config.ps1"

$Config = Get-ConnectionConfig -Root $Root
$LocalPort = if ($null -ne $Config) { [int]$Config.localTunnelPort } else { 18000 }

$connections = Get-NetTCPConnection -LocalPort $LocalPort -ErrorAction SilentlyContinue |
  Where-Object { $_.State -eq "Listen" }

if (-not $connections) {
  Write-Host "No local tunnel is listening on port $LocalPort."
  exit 0
}

$processIds = $connections | Select-Object -ExpandProperty OwningProcess -Unique
foreach ($processId in $processIds) {
  $process = Get-Process -Id $processId -ErrorAction SilentlyContinue
  if ($process -and $process.ProcessName -eq "ssh") {
    Stop-Process -Id $processId
    Write-Host "Stopped SSH tunnel process $processId."
  }
}
