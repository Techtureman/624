Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
. "$PSScriptRoot\connection-config.ps1"

$Config = Get-ConnectionConfig -Root $Root -PromptIfMissing
if (-not (Test-RemoteConnectionConfig -Config $Config)) {
  Write-Host "Connection mode is local; remote backend was not started."
  exit 0
}

Ensure-RemoteSshAuthentication -Config $Config -Root $Root

$Ssh = Get-SshCommandParts -Config $Config
$RemoteProject = [string]$Config.ssh.remoteProject
$RemotePython = [string]$Config.ssh.remotePython
$RemoteBackendPort = [int]$Config.remoteBackendPort

$RemoteCommand = @"
set -e
cd "$RemoteProject"
if curl -fsS http://127.0.0.1:$RemoteBackendPort/health >/dev/null 2>&1; then
  echo "Backend already healthy on 127.0.0.1:$RemoteBackendPort"
else
  nohup env FF_HOST=127.0.0.1 FF_PORT=$RemoteBackendPort "$RemotePython" backend.py > backend.log 2>&1 &
  echo `$! > backend.pid
  echo "Started backend pid `$(cat backend.pid)"
  sleep 1
fi
curl -fsS http://127.0.0.1:$RemoteBackendPort/health
"@

$sshArgs = New-SshArgumentList -Ssh $Ssh
if ($Ssh.AuthMode -ne "password" -and -not $Ssh.HasKey -and -not [string]::IsNullOrWhiteSpace($Ssh.KeyPath)) {
  Write-Host "SSH key was configured but not found: $($Ssh.KeyPath)"
}
$sshArgs += @($Ssh.Target, $RemoteCommand)

$result = Invoke-SshProcess -Arguments $sshArgs -TimeoutSeconds 60
if (-not [string]::IsNullOrWhiteSpace($result.StdOut)) {
  Write-Host $result.StdOut.Trim()
}
if (-not [string]::IsNullOrWhiteSpace($result.StdErr)) {
  Write-Host $result.StdErr.Trim()
}
if ($result.TimedOut) {
  throw "Remote backend startup timed out after 60 seconds. Check whether the AutoDL instance is running and reachable."
}
if ($result.ExitCode -ne 0) {
  throw "Remote backend startup failed with SSH exit code $($result.ExitCode)."
}
