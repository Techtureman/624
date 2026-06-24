Set-StrictMode -Version Latest

function Get-ConnectionConfigPath {
  param([Parameter(Mandatory = $true)][string]$Root)
  return (Join-Path $Root "config\connection.json")
}

function ConvertTo-ExpandedPath {
  param([string]$Path)

  if ([string]::IsNullOrWhiteSpace($Path)) {
    return ""
  }

  $expanded = [Environment]::ExpandEnvironmentVariables($Path.Trim())
  if ($expanded -eq "~") {
    return $env:USERPROFILE
  }
  if ($expanded.StartsWith("~\")) {
    return (Join-Path $env:USERPROFILE $expanded.Substring(2))
  }
  if ($expanded.StartsWith("~/")) {
    return (Join-Path $env:USERPROFILE $expanded.Substring(2))
  }
  return $expanded
}

function Read-ConnectionConfig {
  param([Parameter(Mandatory = $true)][string]$Root)

  $path = Get-ConnectionConfigPath -Root $Root
  if (-not (Test-Path -LiteralPath $path)) {
    return $null
  }

  return Get-Content -LiteralPath $path -Raw | ConvertFrom-Json
}

function Save-ConnectionConfig {
  param(
    [Parameter(Mandatory = $true)][string]$Root,
    [Parameter(Mandatory = $true)]$Config
  )

  $path = Get-ConnectionConfigPath -Root $Root
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path) | Out-Null
  $Config | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $path -Encoding UTF8
  return $path
}

function Read-ValueOrDefault {
  param(
    [Parameter(Mandatory = $true)][string]$Prompt,
    [string]$Default = ""
  )

  if ([string]::IsNullOrWhiteSpace($Default)) {
    return (Read-Host $Prompt).Trim()
  }

  $value = Read-Host "$Prompt [$Default]"
  if ([string]::IsNullOrWhiteSpace($value)) {
    return $Default
  }
  return $value.Trim()
}

function New-InteractiveConnectionConfig {
  param([Parameter(Mandatory = $true)][string]$Root)

  Write-Host ""
  Write-Host "== First-time backend connection setup =="
  Write-Host "This creates config\connection.json on this computer only."
  Write-Host "Passwords are not saved. Leave SSH key empty if you want OpenSSH to ask for a password."
  Write-Host ""

  $modeChoice = Read-ValueOrDefault -Prompt "Use remote SSH backend? Enter Y for remote, N for local only" -Default "Y"
  if ($modeChoice -match '^(n|no|N|NO)$') {
    $config = [ordered]@{
      mode = "local"
      frontendPort = 5175
      localBackendPort = 8000
      localTunnelPort = 18000
      remoteBackendPort = 8000
      ssh = [ordered]@{
        host = ""
        port = 22
        user = "root"
        keyPath = ""
        remoteProject = ""
        remotePython = "python"
      }
    }
    Save-ConnectionConfig -Root $Root -Config $config | Out-Null
    return [pscustomobject]$config
  }

  $hostName = Read-ValueOrDefault -Prompt "SSH host, for example connect.example.com"
  while ([string]::IsNullOrWhiteSpace($hostName)) {
    $hostName = Read-ValueOrDefault -Prompt "SSH host is required"
  }

  $sshPort = Read-ValueOrDefault -Prompt "SSH port" -Default "22"
  $sshUser = Read-ValueOrDefault -Prompt "SSH user" -Default "root"
  $remoteProject = Read-ValueOrDefault -Prompt "Remote project folder containing backend.py" -Default "/root/autodl-tmp/FractalForensics-main"
  $remotePython = Read-ValueOrDefault -Prompt "Remote Python executable" -Default "/root/miniconda3/bin/python"
  $keyPath = Read-ValueOrDefault -Prompt "SSH private key path, optional" -Default ""
  $localTunnelPort = Read-ValueOrDefault -Prompt "Local tunnel port" -Default "18000"
  $remoteBackendPort = Read-ValueOrDefault -Prompt "Remote backend port" -Default "8000"

  $config = [ordered]@{
    mode = "remote"
    frontendPort = 5175
    localBackendPort = 8000
    localTunnelPort = [int]$localTunnelPort
    remoteBackendPort = [int]$remoteBackendPort
    ssh = [ordered]@{
      host = $hostName
      port = [int]$sshPort
      user = $sshUser
      keyPath = $keyPath
      remoteProject = $remoteProject
      remotePython = $remotePython
    }
  }

  $savedPath = Save-ConnectionConfig -Root $Root -Config $config
  Write-Host ""
  Write-Host "Saved connection config: $savedPath"
  Write-Host ""
  return [pscustomobject]$config
}

function Get-ConnectionConfig {
  param(
    [Parameter(Mandatory = $true)][string]$Root,
    [switch]$PromptIfMissing
  )

  $config = Read-ConnectionConfig -Root $Root
  if ($null -eq $config -and $PromptIfMissing) {
    $config = New-InteractiveConnectionConfig -Root $Root
  }

  if ($null -eq $config) {
    return $null
  }

  if (-not $config.PSObject.Properties.Name.Contains("mode")) {
    $config | Add-Member -NotePropertyName mode -NotePropertyValue "remote"
  }
  if (-not $config.PSObject.Properties.Name.Contains("frontendPort")) {
    $config | Add-Member -NotePropertyName frontendPort -NotePropertyValue 5175
  }
  if (-not $config.PSObject.Properties.Name.Contains("localBackendPort")) {
    $config | Add-Member -NotePropertyName localBackendPort -NotePropertyValue 8000
  }
  if (-not $config.PSObject.Properties.Name.Contains("localTunnelPort")) {
    $config | Add-Member -NotePropertyName localTunnelPort -NotePropertyValue 18000
  }
  if (-not $config.PSObject.Properties.Name.Contains("remoteBackendPort")) {
    $config | Add-Member -NotePropertyName remoteBackendPort -NotePropertyValue 8000
  }

  return $config
}

function Test-RemoteConnectionConfig {
  param([Parameter(Mandatory = $true)]$Config)

  if ($Config.mode -ne "remote") {
    return $false
  }
  if ($null -eq $Config.ssh) {
    throw "Remote mode requires ssh settings in config\connection.json."
  }
  foreach ($name in @("host", "port", "user", "remoteProject", "remotePython")) {
    $value = $Config.ssh.$name
    if ([string]::IsNullOrWhiteSpace([string]$value)) {
      throw "Missing ssh.$name in config\connection.json."
    }
  }
  return $true
}

function Get-SshCommandParts {
  param([Parameter(Mandatory = $true)]$Config)

  $keyPath = ""
  if ($Config.ssh.PSObject.Properties.Name.Contains("keyPath")) {
    $keyPath = ConvertTo-ExpandedPath -Path ([string]$Config.ssh.keyPath)
  }

  $hostName = [string]$Config.ssh.host
  $port = [string]$Config.ssh.port
  $user = [string]$Config.ssh.user

  if (-not [string]::IsNullOrWhiteSpace($env:AUTODL_SSH_HOST)) {
    $hostName = $env:AUTODL_SSH_HOST
  }
  if (-not [string]::IsNullOrWhiteSpace($env:AUTODL_SSH_PORT)) {
    $port = $env:AUTODL_SSH_PORT
  }
  if (-not [string]::IsNullOrWhiteSpace($env:AUTODL_SSH_USER)) {
    $user = $env:AUTODL_SSH_USER
  }

  $authMode = if ($env:AUTODL_SSH_AUTH_MODE -eq "password") { "password" } else { "key" }
  $hasKey = $authMode -ne "password" -and
    -not [string]::IsNullOrWhiteSpace($keyPath) -and
    (Test-Path -LiteralPath $keyPath)

  return [pscustomobject]@{
    Host = $hostName
    Port = $port
    User = $user
    Target = "$user@$hostName"
    KeyPath = $keyPath
    HasKey = $hasKey
    AuthMode = $authMode
  }
}

function New-SshArgumentList {
  param(
    [Parameter(Mandatory = $true)]$Ssh,
    [string[]]$ExtraOptions = @(),
    [int]$PasswordPrompts = 3
  )

  $sshArgs = @(
    "-p", $Ssh.Port,
    "-o", "StrictHostKeyChecking=accept-new",
    "-o", "ConnectTimeout=10"
  )

  if ($Ssh.AuthMode -eq "password") {
    $sshArgs += @(
      "-o", "BatchMode=no",
      "-o", "PubkeyAuthentication=no",
      "-o", "PreferredAuthentications=password,keyboard-interactive",
      "-o", "KbdInteractiveAuthentication=yes",
      "-o", "NumberOfPasswordPrompts=$PasswordPrompts"
    )
  } elseif ($Ssh.HasKey) {
    $sshArgs += @(
      "-i", $Ssh.KeyPath,
      "-o", "BatchMode=yes",
      "-o", "IdentitiesOnly=yes"
    )
  } else {
    $sshArgs += @(
      "-o", "BatchMode=yes"
    )
  }

  if ($ExtraOptions.Count -gt 0) {
    $sshArgs += $ExtraOptions
  }

  return $sshArgs
}

function ConvertTo-NativeCommandArgument {
  param([AllowNull()][string]$Argument)

  if ($null -eq $Argument) {
    return '""'
  }

  if ($Argument -notmatch '[\s"]') {
    return $Argument
  }

  $result = '"'
  $backslashes = 0
  foreach ($ch in $Argument.ToCharArray()) {
    if ($ch -eq '\') {
      $backslashes++
      continue
    }

    if ($ch -eq '"') {
      $result += ('\' * (($backslashes * 2) + 1))
      $result += '"'
      $backslashes = 0
      continue
    }

    if ($backslashes -gt 0) {
      $result += ('\' * $backslashes)
      $backslashes = 0
    }
    $result += $ch
  }

  if ($backslashes -gt 0) {
    $result += ('\' * ($backslashes * 2))
  }
  $result += '"'
  return $result
}

function Join-NativeCommandArguments {
  param([string[]]$Arguments)

  $quoted = @()
  foreach ($argument in $Arguments) {
    $quoted += ConvertTo-NativeCommandArgument -Argument $argument
  }
  return ($quoted -join " ")
}

function Invoke-SshProcess {
  param(
    [Parameter(Mandatory = $true)][string[]]$Arguments,
    [int]$TimeoutSeconds = 30
  )

  $process = Start-SshProbeProcess -Arguments $Arguments

  try {
    if (-not $process.WaitForExit($TimeoutSeconds * 1000)) {
      try {
        $process.Kill()
      } catch {
      }

      return [pscustomobject]@{
        ExitCode = -1
        TimedOut = $true
        StdOut = ""
        StdErr = "SSH command timed out after $TimeoutSeconds seconds."
      }
    }

    return [pscustomobject]@{
      ExitCode = $process.ExitCode
      TimedOut = $false
      StdOut = $process.StandardOutput.ReadToEnd()
      StdErr = $process.StandardError.ReadToEnd()
    }
  } finally {
    $process.Dispose()
  }
}

function Start-SshProbeProcess {
  param([Parameter(Mandatory = $true)][string[]]$Arguments)

  $startInfo = New-Object System.Diagnostics.ProcessStartInfo
  $startInfo.FileName = "ssh.exe"
  $startInfo.Arguments = Join-NativeCommandArguments -Arguments $Arguments
  $startInfo.UseShellExecute = $false
  $startInfo.RedirectStandardInput = $true
  $startInfo.RedirectStandardOutput = $true
  $startInfo.RedirectStandardError = $true
  $startInfo.CreateNoWindow = $true

  $process = New-Object System.Diagnostics.Process
  $process.StartInfo = $startInfo

  try {
    [void]$process.Start()
    $process.StandardInput.Close()
    return $process
  } catch {
    $process.Dispose()
    throw
  }
}

function Start-SshDetached {
  param([Parameter(Mandatory = $true)][string[]]$Arguments)

  $startInfo = New-Object System.Diagnostics.ProcessStartInfo
  $startInfo.FileName = "ssh.exe"
  $startInfo.Arguments = Join-NativeCommandArguments -Arguments $Arguments
  $startInfo.UseShellExecute = $false
  $startInfo.RedirectStandardInput = $true
  $startInfo.CreateNoWindow = $true
  $startInfo.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden

  $process = New-Object System.Diagnostics.Process
  $process.StartInfo = $startInfo
  [void]$process.Start()
  $process.StandardInput.Close()
  return $process
}

function Invoke-SshLoginProbe {
  param(
    [Parameter(Mandatory = $true)]$Ssh,
    [int]$PasswordPrompts = 1,
    [int]$TimeoutSeconds = 18,
    [switch]$PublicKeyOnly
  )

  if ($PublicKeyOnly) {
    $sshArgs = @(
      "-p", $Ssh.Port,
      "-o", "BatchMode=yes",
      "-o", "PreferredAuthentications=publickey",
      "-o", "NumberOfPasswordPrompts=0",
      "-o", "StrictHostKeyChecking=accept-new",
      "-o", "ConnectTimeout=8",
      "-o", "LogLevel=ERROR"
    )

    if ($Ssh.HasKey) {
      $sshArgs += @("-i", $Ssh.KeyPath, "-o", "IdentitiesOnly=yes")
    }
  } else {
    $sshArgs = New-SshArgumentList -Ssh $Ssh -PasswordPrompts $PasswordPrompts -ExtraOptions @(
      "-o", "LogLevel=ERROR"
    )
  }

  $sshArgs += @($Ssh.Target, "echo __AUTODL_SSH_OK__")
  $result = Invoke-SshProcess -Arguments $sshArgs -TimeoutSeconds $TimeoutSeconds
  $output = (($result.StdOut, $result.StdErr) -join "`n")

  return [pscustomobject]@{
    Success = (-not $result.TimedOut) -and $result.ExitCode -eq 0 -and ($output -match "__AUTODL_SSH_OK__")
    TimedOut = $result.TimedOut
    ExitCode = $result.ExitCode
    StdOut = $result.StdOut
    StdErr = $result.StdErr
  }
}

function Test-SshLogin {
  param(
    [Parameter(Mandatory = $true)]$Ssh,
    [int]$PasswordPrompts = 1
  )

  try {
    $result = Invoke-SshLoginProbe -Ssh $Ssh -PasswordPrompts $PasswordPrompts
    return $result.Success
  } catch {
    return $false
  }
}

function Test-SshPasswordlessLogin {
  param([Parameter(Mandatory = $true)]$Ssh)

  try {
    $result = Invoke-SshLoginProbe -Ssh $Ssh -PublicKeyOnly -TimeoutSeconds 12
    return $result.Success
  } catch {
    return $false
  }
}

function ConvertFrom-SshLoginCommand {
  param(
    [Parameter(Mandatory = $true)][string]$Command,
    [Parameter(Mandatory = $true)]$Config
  )

  $errors = $null
  $tokens = [System.Management.Automation.PSParser]::Tokenize($Command, [ref]$errors)
  if ($null -ne $errors -and $errors.Count -gt 0) {
    throw "Unable to parse the SSH login command."
  }

  $parts = @()
  foreach ($token in $tokens) {
    if ($token.Type -in @("Command", "CommandArgument", "CommandParameter", "String", "Number")) {
      $parts += [string]$token.Content
    }
  }

  if ($parts.Count -eq 0) {
    throw "SSH login command is empty."
  }

  $startIndex = 0
  $commandName = [System.IO.Path]::GetFileNameWithoutExtension($parts[0])
  if ($commandName -ieq "ssh") {
    $startIndex = 1
  }

  $port = [string]$Config.ssh.port
  $user = [string]$Config.ssh.user
  $target = ""
  $optionsWithValues = @(
    "-B", "-b", "-c", "-D", "-E", "-F", "-I", "-i", "-J", "-L", "-l",
    "-m", "-O", "-o", "-Q", "-R", "-S", "-W", "-w"
  )

  $index = $startIndex
  while ($index -lt $parts.Count) {
    $part = $parts[$index]

    if ($part -eq "-p") {
      $index++
      if ($index -ge $parts.Count) {
        throw "SSH login command is missing a port after -p."
      }
      $port = $parts[$index]
      $index++
      continue
    }

    if ($part -match '^-p(\d+)$') {
      $port = $Matches[1]
      $index++
      continue
    }

    if ($part -eq "-l") {
      $index++
      if ($index -ge $parts.Count) {
        throw "SSH login command is missing a user after -l."
      }
      $user = $parts[$index]
      $index++
      continue
    }

    if ($optionsWithValues -contains $part) {
      $index += 2
      continue
    }

    if ($part.StartsWith("-")) {
      $index++
      continue
    }

    if ([string]::IsNullOrWhiteSpace($target)) {
      $target = $part
    }
    $index++
  }

  if ([string]::IsNullOrWhiteSpace($target)) {
    throw "SSH login command must include a target such as root@connect.example.com."
  }

  $hostName = $target
  if ($target.Contains("@")) {
    $targetParts = $target -split "@", 2
    $user = $targetParts[0]
    $hostName = $targetParts[1]
  }

  $portNumber = 0
  if (-not [int]::TryParse($port, [ref]$portNumber) -or $portNumber -le 0) {
    throw "SSH port must be a positive number."
  }

  if ([string]::IsNullOrWhiteSpace($user) -or [string]::IsNullOrWhiteSpace($hostName)) {
    throw "SSH login command must include both user and host."
  }

  return [pscustomobject]@{
    Host = $hostName
    Port = [string]$portNumber
    User = $user
  }
}

function Set-SshLoginOverride {
  param(
    [Parameter(Mandatory = $true)]$Config,
    [Parameter(Mandatory = $true)]$ParsedLogin
  )

  $Config.ssh.host = $ParsedLogin.Host
  $Config.ssh.port = [int]$ParsedLogin.Port
  $Config.ssh.user = $ParsedLogin.User

  $env:AUTODL_SSH_HOST = $ParsedLogin.Host
  $env:AUTODL_SSH_PORT = [string]$ParsedLogin.Port
  $env:AUTODL_SSH_USER = $ParsedLogin.User
}

function Initialize-SshAskPass {
  param([Parameter(Mandatory = $true)][string]$PlainPassword)

  $askPassDir = Join-Path ([System.IO.Path]::GetTempPath()) "competition-autodl-askpass"
  New-Item -ItemType Directory -Force -Path $askPassDir | Out-Null

  $askPassCmd = Join-Path $askPassDir "autodl-ssh-askpass.cmd"
  if (-not (Test-Path -LiteralPath $askPassCmd)) {
    @'
@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false; [Console]::Write([System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($env:AUTODL_SSH_PASSWORD_B64)))"
'@ | Set-Content -LiteralPath $askPassCmd -Encoding ASCII
  }

  $passwordBytes = [System.Text.Encoding]::UTF8.GetBytes($PlainPassword)
  $env:AUTODL_SSH_PASSWORD_B64 = [Convert]::ToBase64String($passwordBytes)
  $env:SSH_ASKPASS = $askPassCmd
  $env:SSH_ASKPASS_REQUIRE = "force"
  if ([string]::IsNullOrWhiteSpace($env:DISPLAY)) {
    $env:DISPLAY = ":0"
  }
}

function Clear-SshAskPassSecrets {
  Remove-Item Env:\AUTODL_SSH_PASSWORD_B64 -ErrorAction SilentlyContinue
  Remove-Item Env:\SSH_ASKPASS -ErrorAction SilentlyContinue
  Remove-Item Env:\SSH_ASKPASS_REQUIRE -ErrorAction SilentlyContinue
}

function Show-SshAuthenticationPage {
  param(
    [Parameter(Mandatory = $true)]$Config,
    [Parameter(Mandatory = $true)][string]$Root
  )

  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing

  function T {
    param([Parameter(Mandatory = $true)][string]$Value)
    return [System.Text.RegularExpressions.Regex]::Unescape($Value)
  }

  function C {
    param([Parameter(Mandatory = $true)][string]$Value)
    return [System.Drawing.ColorTranslator]::FromHtml($Value)
  }

  function UiFont {
    param(
      [float]$Size,
      [System.Drawing.FontStyle]$Style = [System.Drawing.FontStyle]::Regular
    )
    return (New-Object System.Drawing.Font("Microsoft YaHei UI", $Size, $Style))
  }

  $paper = C "#F7F1E5"
  $ink = C "#121417"
  $inkSoft = C "#23282B"
  $teal = C "#0F766E"
  $amber = C "#D97706"
  $line = C "#D8D0C2"
  $muted = C "#6B7280"
  $danger = C "#B42318"
  $white = C "#FFFFFF"

  $textWindowTitle = T "AutoDL \u8fde\u63a5\u542f\u52a8"
  $textBrand = T "AutoDL`r`nBridge"
  $textBadgeChecking = "SSH CHECK"
  $textBadgePassword = "PASSWORD"
  $textCheckingTitle = T "\u6b63\u5728\u68c0\u6d4b\u662f\u5426\u53ef\u4ee5\u514d\u5bc6\u8fde\u63a5"
  $textCheckingDetail = T "\u6b63\u5728\u68c0\u67e5\u672c\u673a SSH \u516c\u94a5\u4e0e AutoDL \u8282\u70b9\u7684\u8fde\u901a\u6027\u3002"
  $textLoginTitle = T "\u9700\u8981\u767b\u5f55 AutoDL"
  $textLoginDetail = T "\u672c\u673a\u6682\u65f6\u65e0\u6cd5\u514d\u5bc6\u8fde\u63a5\u3002\u8bf7\u8f93\u5165 AutoDL \u767b\u5f55\u6307\u4ee4\u548c\u5bc6\u7801\uff0c\u6211\u4f1a\u7ee7\u7eed\u542f\u52a8\u540e\u7aef\u4e0e\u672c\u5730\u9694\u79bb\u7aef\u53e3\u3002"
  $textSuccessTitle = T "\u8fde\u63a5\u5df2\u5c31\u7eea"
  $textSuccessDetail = T "\u5df2\u901a\u8fc7 SSH \u9a8c\u8bc1\uff0c\u6b63\u5728\u542f\u52a8\u8fdc\u7a0b\u540e\u7aef\u548c\u672c\u5730\u96a7\u9053\u3002"
  $textCommandLabel = T "AutoDL \u767b\u5f55\u6307\u4ee4"
  $textPasswordLabel = T "\u5bc6\u7801"
  $textSecretNote = T "\u5bc6\u7801\u53ea\u7528\u4e8e\u672c\u6b21\u542f\u52a8\uff0c\u4e0d\u4f1a\u5199\u5165\u914d\u7f6e\u6587\u4ef6\u3002"
  $textConnect = T "\u8fde\u63a5\u5e76\u542f\u52a8"
  $textConnecting = T "\u8fde\u63a5\u4e2d..."
  $textCancel = T "\u53d6\u6d88"
  $textEmptyError = T "\u8bf7\u586b\u5199\u767b\u5f55\u6307\u4ee4\u548c\u5bc6\u7801\u3002"
  $textVerifyTitle = T "\u6b63\u5728\u9a8c\u8bc1\u767b\u5f55\u4fe1\u606f"
  $textVerifyDetail = T "\u6b63\u5728\u4f7f\u7528\u8fd9\u7ec4\u4e34\u65f6\u51ed\u636e\u5efa\u7acb SSH \u8fde\u63a5\u3002"
  $textLoginFailed = T "SSH \u767b\u5f55\u5931\u8d25\u3002\u8bf7\u68c0\u67e5 AutoDL \u767b\u5f55\u6307\u4ee4\u3001\u5bc6\u7801\u4ee5\u53ca\u670d\u52a1\u5668\u662f\u5426\u5df2\u542f\u52a8\u3002"
  $textParsePrefix = T "\u767b\u5f55\u6307\u4ee4\u65e0\u6cd5\u8bc6\u522b\uff1a"
  $textSideNote = T "\u542f\u52a8\u524d\u68c0\u67e5"
  $textSideDetail = T "\u5148\u5c1d\u8bd5\u672c\u673a\u516c\u94a5\u514d\u5bc6\uff0c\u672a\u901a\u8fc7\u65f6\u518d\u6536\u96c6\u4e34\u65f6\u767b\u5f55\u4fe1\u606f\u3002"
  $textFooter = T "\u524d\u7aef\u5c06\u5728\u8fde\u63a5\u5c31\u7eea\u540e\u81ea\u52a8\u6253\u5f00"

  $defaultCommand = "ssh -p $($Config.ssh.port) $($Config.ssh.user)@$($Config.ssh.host)"

  $form = New-Object System.Windows.Forms.Form
  $form.Text = $textWindowTitle
  $form.StartPosition = "CenterScreen"
  $form.ClientSize = New-Object System.Drawing.Size(780, 540)
  $form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedSingle
  $form.MaximizeBox = $false
  $form.MinimizeBox = $false
  $form.TopMost = $true
  $form.BackColor = $paper

  $leftPanel = New-Object System.Windows.Forms.Panel
  $leftPanel.Location = New-Object System.Drawing.Point(0, 0)
  $leftPanel.Size = New-Object System.Drawing.Size(230, 540)
  $leftPanel.BackColor = $ink
  $form.Controls.Add($leftPanel)

  $accentRail = New-Object System.Windows.Forms.Panel
  $accentRail.Location = New-Object System.Drawing.Point(0, 0)
  $accentRail.Size = New-Object System.Drawing.Size(7, 540)
  $accentRail.BackColor = $amber
  $leftPanel.Controls.Add($accentRail)

  $brandLabel = New-Object System.Windows.Forms.Label
  $brandLabel.Location = New-Object System.Drawing.Point(28, 34)
  $brandLabel.Size = New-Object System.Drawing.Size(180, 82)
  $brandLabel.Text = $textBrand
  $brandLabel.ForeColor = $white
  $brandLabel.BackColor = $ink
  $brandLabel.Font = UiFont 24 ([System.Drawing.FontStyle]::Bold)
  $leftPanel.Controls.Add($brandLabel)

  $sideNoteLabel = New-Object System.Windows.Forms.Label
  $sideNoteLabel.Location = New-Object System.Drawing.Point(30, 170)
  $sideNoteLabel.Size = New-Object System.Drawing.Size(170, 28)
  $sideNoteLabel.Text = $textSideNote
  $sideNoteLabel.ForeColor = C "#F2C078"
  $sideNoteLabel.BackColor = $ink
  $sideNoteLabel.Font = UiFont 10 ([System.Drawing.FontStyle]::Bold)
  $leftPanel.Controls.Add($sideNoteLabel)

  $sideDetailLabel = New-Object System.Windows.Forms.Label
  $sideDetailLabel.Location = New-Object System.Drawing.Point(30, 206)
  $sideDetailLabel.Size = New-Object System.Drawing.Size(168, 108)
  $sideDetailLabel.Text = $textSideDetail
  $sideDetailLabel.ForeColor = C "#D6DBD2"
  $sideDetailLabel.BackColor = $ink
  $sideDetailLabel.Font = UiFont 10
  $leftPanel.Controls.Add($sideDetailLabel)

  $sideLine = New-Object System.Windows.Forms.Panel
  $sideLine.Location = New-Object System.Drawing.Point(30, 426)
  $sideLine.Size = New-Object System.Drawing.Size(168, 1)
  $sideLine.BackColor = $inkSoft
  $leftPanel.Controls.Add($sideLine)

  $footerLabel = New-Object System.Windows.Forms.Label
  $footerLabel.Location = New-Object System.Drawing.Point(30, 448)
  $footerLabel.Size = New-Object System.Drawing.Size(170, 44)
  $footerLabel.Text = $textFooter
  $footerLabel.ForeColor = C "#A8B0A6"
  $footerLabel.BackColor = $ink
  $footerLabel.Font = UiFont 9
  $leftPanel.Controls.Add($footerLabel)

  $stagePanel = New-Object System.Windows.Forms.Panel
  $stagePanel.Location = New-Object System.Drawing.Point(260, 34)
  $stagePanel.Size = New-Object System.Drawing.Size(480, 470)
  $stagePanel.BackColor = $paper
  $form.Controls.Add($stagePanel)

  $badgeLabel = New-Object System.Windows.Forms.Label
  $badgeLabel.Location = New-Object System.Drawing.Point(0, 0)
  $badgeLabel.Size = New-Object System.Drawing.Size(126, 28)
  $badgeLabel.Text = $textBadgeChecking
  $badgeLabel.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
  $badgeLabel.ForeColor = $white
  $badgeLabel.BackColor = $teal
  $badgeLabel.Font = UiFont 8.5 ([System.Drawing.FontStyle]::Bold)
  $stagePanel.Controls.Add($badgeLabel)

  $titleLabel = New-Object System.Windows.Forms.Label
  $titleLabel.Location = New-Object System.Drawing.Point(0, 50)
  $titleLabel.Size = New-Object System.Drawing.Size(458, 54)
  $titleLabel.Text = $textCheckingTitle
  $titleLabel.ForeColor = $ink
  $titleLabel.BackColor = $paper
  $titleLabel.Font = UiFont 20 ([System.Drawing.FontStyle]::Bold)
  $stagePanel.Controls.Add($titleLabel)

  $detailLabel = New-Object System.Windows.Forms.Label
  $detailLabel.Location = New-Object System.Drawing.Point(2, 116)
  $detailLabel.Size = New-Object System.Drawing.Size(452, 54)
  $detailLabel.Text = $textCheckingDetail
  $detailLabel.ForeColor = $muted
  $detailLabel.BackColor = $paper
  $detailLabel.Font = UiFont 10.5
  $stagePanel.Controls.Add($detailLabel)

  $progress = New-Object System.Windows.Forms.ProgressBar
  $progress.Location = New-Object System.Drawing.Point(2, 194)
  $progress.Size = New-Object System.Drawing.Size(452, 10)
  $progress.Style = [System.Windows.Forms.ProgressBarStyle]::Marquee
  $progress.MarqueeAnimationSpeed = 36
  $stagePanel.Controls.Add($progress)

  $divider = New-Object System.Windows.Forms.Panel
  $divider.Location = New-Object System.Drawing.Point(0, 234)
  $divider.Size = New-Object System.Drawing.Size(456, 1)
  $divider.BackColor = $line
  $stagePanel.Controls.Add($divider)

  $inputPanel = New-Object System.Windows.Forms.Panel
  $inputPanel.Location = New-Object System.Drawing.Point(0, 252)
  $inputPanel.Size = New-Object System.Drawing.Size(456, 172)
  $inputPanel.BackColor = $paper
  $inputPanel.Visible = $false
  $stagePanel.Controls.Add($inputPanel)

  $commandLabel = New-Object System.Windows.Forms.Label
  $commandLabel.Location = New-Object System.Drawing.Point(0, 0)
  $commandLabel.Size = New-Object System.Drawing.Size(452, 20)
  $commandLabel.Text = $textCommandLabel
  $commandLabel.ForeColor = $ink
  $commandLabel.BackColor = $paper
  $commandLabel.Font = UiFont 9.5 ([System.Drawing.FontStyle]::Bold)
  $inputPanel.Controls.Add($commandLabel)

  $commandBox = New-Object System.Windows.Forms.TextBox
  $commandBox.Location = New-Object System.Drawing.Point(0, 24)
  $commandBox.Size = New-Object System.Drawing.Size(452, 28)
  $commandBox.Text = $defaultCommand
  $commandBox.Font = UiFont 10.5
  $commandBox.BorderStyle = [System.Windows.Forms.BorderStyle]::FixedSingle
  $inputPanel.Controls.Add($commandBox)

  $passwordLabel = New-Object System.Windows.Forms.Label
  $passwordLabel.Location = New-Object System.Drawing.Point(0, 66)
  $passwordLabel.Size = New-Object System.Drawing.Size(452, 20)
  $passwordLabel.Text = $textPasswordLabel
  $passwordLabel.ForeColor = $ink
  $passwordLabel.BackColor = $paper
  $passwordLabel.Font = UiFont 9.5 ([System.Drawing.FontStyle]::Bold)
  $inputPanel.Controls.Add($passwordLabel)

  $passwordBox = New-Object System.Windows.Forms.TextBox
  $passwordBox.Location = New-Object System.Drawing.Point(0, 90)
  $passwordBox.Size = New-Object System.Drawing.Size(452, 28)
  $passwordBox.UseSystemPasswordChar = $true
  $passwordBox.Font = UiFont 10.5
  $passwordBox.BorderStyle = [System.Windows.Forms.BorderStyle]::FixedSingle
  $inputPanel.Controls.Add($passwordBox)

  $noteLabel = New-Object System.Windows.Forms.Label
  $noteLabel.Location = New-Object System.Drawing.Point(0, 130)
  $noteLabel.Size = New-Object System.Drawing.Size(226, 36)
  $noteLabel.Text = $textSecretNote
  $noteLabel.ForeColor = $muted
  $noteLabel.BackColor = $paper
  $noteLabel.Font = UiFont 9
  $inputPanel.Controls.Add($noteLabel)

  $errorLabel = New-Object System.Windows.Forms.Label
  $errorLabel.Location = New-Object System.Drawing.Point(0, 434)
  $errorLabel.Size = New-Object System.Drawing.Size(456, 34)
  $errorLabel.Text = ""
  $errorLabel.ForeColor = $danger
  $errorLabel.BackColor = $paper
  $errorLabel.Font = UiFont 9
  $errorLabel.Visible = $false
  $stagePanel.Controls.Add($errorLabel)

  $connectButton = New-Object System.Windows.Forms.Button
  $connectButton.Location = New-Object System.Drawing.Point(336, 126)
  $connectButton.Size = New-Object System.Drawing.Size(116, 36)
  $connectButton.Text = $textConnect
  $connectButton.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
  $connectButton.FlatAppearance.BorderSize = 0
  $connectButton.BackColor = $teal
  $connectButton.ForeColor = $white
  $connectButton.Font = UiFont 9.5 ([System.Drawing.FontStyle]::Bold)
  $connectButton.Visible = $false
  $inputPanel.Controls.Add($connectButton)

  $cancelButton = New-Object System.Windows.Forms.Button
  $cancelButton.Location = New-Object System.Drawing.Point(246, 126)
  $cancelButton.Size = New-Object System.Drawing.Size(86, 36)
  $cancelButton.Text = $textCancel
  $cancelButton.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
  $cancelButton.FlatAppearance.BorderColor = $line
  $cancelButton.BackColor = $paper
  $cancelButton.ForeColor = $ink
  $cancelButton.Font = UiFont 9.5
  $cancelButton.DialogResult = [System.Windows.Forms.DialogResult]::Cancel
  $cancelButton.Visible = $false
  $inputPanel.Controls.Add($cancelButton)

  $form.AcceptButton = $connectButton
  $form.CancelButton = $cancelButton

  $showLoginPage = {
    param([string]$Message)

    $badgeLabel.Text = $textBadgePassword
    $badgeLabel.BackColor = $amber
    $titleLabel.Text = $textLoginTitle
    $detailLabel.Text = $textLoginDetail
    $progress.Visible = $false
    $inputPanel.Visible = $true
    $connectButton.Visible = $true
    $cancelButton.Visible = $true
    $connectButton.Text = $textConnect
    $connectButton.Enabled = $true
    $cancelButton.Enabled = $true
    $commandBox.Enabled = $true
    $passwordBox.Enabled = $true

    if ([string]::IsNullOrWhiteSpace($Message)) {
      $errorLabel.Visible = $false
      $errorLabel.Text = ""
    } else {
      $errorLabel.Text = $Message
      $errorLabel.Visible = $true
    }

    $commandBox.SelectAll()
    $commandBox.Focus()
  }

  $showWorkingState = {
    param([string]$Title, [string]$Detail)

    $connectButton.Text = $textConnecting
    $titleLabel.Text = $Title
    $detailLabel.Text = $Detail
    $progress.Visible = $true
    $connectButton.Enabled = $false
    $cancelButton.Enabled = $false
    $commandBox.Enabled = $false
    $passwordBox.Enabled = $false
    $errorLabel.Visible = $false
    $form.Refresh()
    [System.Windows.Forms.Application]::DoEvents()
  }

  $finish = {
    param([string]$Mode)

    $badgeLabel.Text = "READY"
    $badgeLabel.BackColor = $teal
    $titleLabel.Text = $textSuccessTitle
    $detailLabel.Text = $textSuccessDetail
    $progress.Visible = $false
    $inputPanel.Visible = $false
    $connectButton.Visible = $false
    $cancelButton.Visible = $false
    $errorLabel.Visible = $false
    $form.Tag = [pscustomobject]@{ AuthMode = $Mode }
    $form.Refresh()
    Start-Sleep -Milliseconds 420
    $form.DialogResult = [System.Windows.Forms.DialogResult]::OK
    $form.Close()
  }

  $script:activeProbe = $null
  $script:activeProbeMode = ""
  $script:activeProbeDeadline = $null

  $probeTimer = New-Object System.Windows.Forms.Timer
  $probeTimer.Interval = 250
  $probeTimer.Add_Tick({
    if ($null -eq $script:activeProbe) {
      $probeTimer.Stop()
      return
    }

    if ((Get-Date) -gt $script:activeProbeDeadline) {
      $probeTimer.Stop()
      try {
        if (-not $script:activeProbe.HasExited) {
          $script:activeProbe.Kill()
        }
      } catch {
      }
      $script:activeProbe.Dispose()
      $script:activeProbe = $null
      $env:AUTODL_SSH_AUTH_READY = ""

      if ($script:activeProbeMode -eq "key") {
        & $showLoginPage ""
      } else {
        & $showLoginPage (T "SSH \u8fde\u63a5\u8d85\u65f6\u3002\u8bf7\u786e\u8ba4 AutoDL \u5b9e\u4f8b\u5df2\u542f\u52a8\uff0c\u767b\u5f55\u6307\u4ee4\u4e0e\u5bc6\u7801\u6b63\u786e\u3002")
      }
      return
    }

    if (-not $script:activeProbe.HasExited) {
      return
    }

    $probeTimer.Stop()
    $stdOut = $script:activeProbe.StandardOutput.ReadToEnd()
    $stdErr = $script:activeProbe.StandardError.ReadToEnd()
    $exitCode = $script:activeProbe.ExitCode
    $mode = $script:activeProbeMode
    $script:activeProbe.Dispose()
    $script:activeProbe = $null
    $output = (($stdOut, $stdErr) -join "`n")
    $success = $exitCode -eq 0 -and $output -match "__AUTODL_SSH_OK__"

    if ($success) {
      $env:AUTODL_SSH_AUTH_READY = "1"
      if ($mode -eq "key") {
        $env:AUTODL_SSH_AUTH_MODE = "key"
        Clear-SshAskPassSecrets
        & $finish "key"
      } else {
        $env:AUTODL_SSH_AUTH_MODE = "password"
        Save-ConnectionConfig -Root $Root -Config $Config | Out-Null
        & $finish "password"
      }
      return
    }

    $env:AUTODL_SSH_AUTH_READY = ""
    if ($mode -eq "key") {
      & $showLoginPage ""
    } else {
      & $showLoginPage $textLoginFailed
    }
  })

  $startProbe = {
    param(
      [string]$Mode,
      [string[]]$Arguments,
      [int]$TimeoutSeconds
    )

    if ($null -ne $script:activeProbe) {
      try {
        if (-not $script:activeProbe.HasExited) {
          $script:activeProbe.Kill()
        }
      } catch {
      }
      $script:activeProbe.Dispose()
      $script:activeProbe = $null
    }

    $script:activeProbe = Start-SshProbeProcess -Arguments $Arguments
    $script:activeProbeMode = $Mode
    $script:activeProbeDeadline = (Get-Date).AddSeconds($TimeoutSeconds)
    $probeTimer.Start()
  }

  $connectButton.Add_Click({
    if ($null -ne $script:activeProbe) {
      return
    }

    if ([string]::IsNullOrWhiteSpace($commandBox.Text) -or [string]::IsNullOrWhiteSpace($passwordBox.Text)) {
      & $showLoginPage $textEmptyError
      return
    }

    & $showWorkingState $textVerifyTitle $textVerifyDetail
    try {
      $parsedLogin = ConvertFrom-SshLoginCommand -Command $commandBox.Text.Trim() -Config $Config
      Set-SshLoginOverride -Config $Config -ParsedLogin $parsedLogin
      $env:AUTODL_SSH_AUTH_MODE = "password"
      Initialize-SshAskPass -PlainPassword $passwordBox.Text

      $ssh = Get-SshCommandParts -Config $Config
      $sshArgs = New-SshArgumentList -Ssh $ssh -PasswordPrompts 1 -ExtraOptions @(
        "-o", "LogLevel=ERROR"
      )
      $sshArgs += @($ssh.Target, "echo __AUTODL_SSH_OK__")
      & $startProbe "password" $sshArgs 20
    } catch {
      & $showLoginPage ($textParsePrefix + " " + $_.Exception.Message)
    }
  })

  $form.Add_Shown({
    $form.Refresh()
    [System.Windows.Forms.Application]::DoEvents()

    try {
      $ssh = Get-SshCommandParts -Config $Config
      $sshArgs = @(
        "-p", $ssh.Port,
        "-o", "BatchMode=yes",
        "-o", "PreferredAuthentications=publickey",
        "-o", "NumberOfPasswordPrompts=0",
        "-o", "StrictHostKeyChecking=accept-new",
        "-o", "ConnectTimeout=8",
        "-o", "LogLevel=ERROR"
      )

      if ($ssh.HasKey) {
        $sshArgs += @("-i", $ssh.KeyPath, "-o", "IdentitiesOnly=yes")
      }

      $sshArgs += @($ssh.Target, "echo __AUTODL_SSH_OK__")
      & $startProbe "key" $sshArgs 12
    } catch {
      & $showLoginPage ""
    }
  })

  $form.Add_FormClosing({
    if ($null -ne $script:activeProbe) {
      try {
        if (-not $script:activeProbe.HasExited) {
          $script:activeProbe.Kill()
        }
      } catch {
      }
      $script:activeProbe.Dispose()
      $script:activeProbe = $null
    }
    $probeTimer.Stop()
  })

  $dialogResult = $form.ShowDialog()
  if ($dialogResult -ne [System.Windows.Forms.DialogResult]::OK -or $null -eq $form.Tag) {
    throw "AutoDL SSH login was cancelled."
  }

  return $form.Tag
}

function Ensure-RemoteSshAuthentication {
  param(
    [Parameter(Mandatory = $true)]$Config,
    [Parameter(Mandatory = $true)][string]$Root
  )

  if ($Config.mode -ne "remote") {
    return
  }

  if ($env:AUTODL_SSH_AUTH_READY -eq "1") {
    return
  }

  if ($null -eq (Get-Command ssh.exe -ErrorAction SilentlyContinue)) {
    throw "ssh.exe was not found. Install Windows OpenSSH Client or Git for Windows, then start the project again."
  }

  Write-Host "[ssh] Opening AutoDL connection launcher..."
  $result = Show-SshAuthenticationPage -Config $Config -Root $Root
  if ($result.AuthMode -eq "key") {
    Write-Host "[ssh] Passwordless login is available."
  } else {
    Write-Host "[ssh] Password login verified."
  }
}
