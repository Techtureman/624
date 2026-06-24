Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
. "$PSScriptRoot\connection-config.ps1"

$configPath = Get-ConnectionConfigPath -Root $Root
if (Test-Path -LiteralPath $configPath) {
  Write-Host "Existing config: $configPath"
  $overwrite = Read-ValueOrDefault -Prompt "Overwrite this connection config? Enter Y or N" -Default "Y"
  if ($overwrite -match '^(n|no|N|NO)$') {
    Write-Host "Kept existing config."
    exit 0
  }
}

New-InteractiveConnectionConfig -Root $Root | Out-Null
Write-Host "Connection setup complete."
