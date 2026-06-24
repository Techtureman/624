Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
. "$PSScriptRoot\connection-config.ps1"

$Config = Get-ConnectionConfig -Root $Root -PromptIfMissing
if (-not (Test-RemoteConnectionConfig -Config $Config)) {
  Write-Host "Connection mode is local; SSH tunnel was not started."
  exit 0
}

$LocalPort = [int]$Config.localTunnelPort
$RemotePort = [int]$Config.remoteBackendPort

$existing = Get-NetTCPConnection -LocalPort $LocalPort -ErrorAction SilentlyContinue |
  Where-Object { $_.State -eq "Listen" } |
  Select-Object -First 1

if ($existing) {
  Write-Host "Tunnel already listening on http://127.0.0.1:$LocalPort"
  exit 0
}

Ensure-RemoteSshAuthentication -Config $Config -Root $Root

$Ssh = Get-SshCommandParts -Config $Config

$sshArgs = New-SshArgumentList -Ssh $Ssh -ExtraOptions @(
  "-N",
  "-L", "127.0.0.1:$LocalPort`:127.0.0.1:$RemotePort",
  "-o", "ExitOnForwardFailure=yes"
)
if ($Ssh.AuthMode -ne "password" -and -not $Ssh.HasKey -and -not [string]::IsNullOrWhiteSpace($Ssh.KeyPath)) {
  Write-Host "SSH key was configured but not found: $($Ssh.KeyPath)"
}
$sshArgs += @($Ssh.Target)

$tunnelProcess = Start-SshDetached -Arguments $sshArgs
$tunnelProcess.Dispose()

Write-Host "Waiting for tunnel health at http://127.0.0.1:$LocalPort/health"

$deadline = (Get-Date).AddSeconds(90)
while ((Get-Date) -lt $deadline) {
  try {
    Invoke-RestMethod -Uri "http://127.0.0.1:$LocalPort/health" -TimeoutSec 2 | ConvertTo-Json -Depth 5
    exit 0
  } catch {
    Start-Sleep -Seconds 2
  }
}

throw "SSH tunnel did not become healthy within 90 seconds. Check the SSH host, port, password/key, and remote backend."
