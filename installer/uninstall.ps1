param(
  [string]$InstallRoot  = (Join-Path $env:LOCALAPPDATA 'LaunchpadSControl'),
  [string]$ConfigRoot   = (Join-Path $env:APPDATA 'launchpad-s-control'),
  [string]$RunKeyPath   = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run',
  [string]$StartMenuDir = (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'),
  [switch]$PurgeConfig
)
$ErrorActionPreference = 'Stop'
$ExeName = 'LaunchpadSControl.exe'
$RunValueName = 'LaunchpadSControl'
$ProcName = [System.IO.Path]::GetFileNameWithoutExtension($ExeName)

# 1. Stop a running instance.
Get-Process -Name $ProcName -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

# 2. Remove autostart value (idempotent).
if (Test-Path $RunKeyPath) {
  Remove-ItemProperty -Path $RunKeyPath -Name $RunValueName -ErrorAction SilentlyContinue
}

# 3. Remove install dir + Start Menu shortcut.
if (Test-Path $InstallRoot) { Remove-Item -Path $InstallRoot -Recurse -Force }
$lnk = Join-Path $StartMenuDir 'Launchpad S Control.lnk'
if (Test-Path $lnk) { Remove-Item -Path $lnk -Force }

# 4. Config: keep by default.
if ($PurgeConfig -and (Test-Path $ConfigRoot)) {
  Remove-Item -Path $ConfigRoot -Recurse -Force
  Write-Host 'Launchpad S Control: dezinstalat (config sters).'
} else {
  Write-Host 'Launchpad S Control: dezinstalat (config pastrat).'
}
