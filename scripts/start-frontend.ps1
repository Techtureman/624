Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
. "$PSScriptRoot\connection-config.ps1"

$Config = Get-ConnectionConfig -Root $Root
$FrontendDir = Join-Path $Root "frontend"
$Port = if ($null -ne $Config) { [int]$Config.frontendPort } else { 5175 }

$Host.UI.RawUI.WindowTitle = "Competition Frontend (Vite)"
Set-Location $FrontendDir
npm run dev -- --host 127.0.0.1 --port $Port
