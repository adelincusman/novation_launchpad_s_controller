param(
  [string]$InstallRoot  = (Join-Path $env:LOCALAPPDATA 'LaunchpadSControl'),
  [string]$ConfigRoot   = (Join-Path $env:APPDATA 'launchpad-s-control'),
  [string]$RunKeyPath   = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run',
  [string]$StartMenuDir = (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'),
  [string]$Source       = (Join-Path $PSScriptRoot 'win-unpacked'),
  [switch]$NoLaunch
)
$ErrorActionPreference = 'Stop'
$ExeName = 'LaunchpadSControl.exe'
$RunValueName = 'LaunchpadSControl'
$ProcName = [System.IO.Path]::GetFileNameWithoutExtension($ExeName)

# 1. Stop a running instance so files can be replaced.
Get-Process -Name $ProcName -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

$isUpdate = Test-Path $InstallRoot

# 2. Copy binaries (create or overwrite). Never touch $ConfigRoot.
New-Item -ItemType Directory -Force -Path $InstallRoot | Out-Null
Copy-Item -Path (Join-Path $Source '*') -Destination $InstallRoot -Recurse -Force

# 3. Idempotent autostart (HKCU Run key).
$ExePath = Join-Path $InstallRoot $ExeName
if (-not (Test-Path $RunKeyPath)) { New-Item -Path $RunKeyPath -Force | Out-Null }
$cmd = '"{0}" --hidden' -f $ExePath
New-ItemProperty -Path $RunKeyPath -Name $RunValueName -Value $cmd -PropertyType String -Force | Out-Null

# 4. Start Menu shortcut (best-effort).
try {
  if (-not (Test-Path $StartMenuDir)) { New-Item -ItemType Directory -Force -Path $StartMenuDir | Out-Null }
  $lnk = Join-Path $StartMenuDir 'Launchpad S Control.lnk'
  $sh = New-Object -ComObject WScript.Shell
  $s = $sh.CreateShortcut($lnk)
  $s.TargetPath = $ExePath
  $s.WorkingDirectory = $InstallRoot
  $s.Save()
} catch { Write-Warning "Nu am putut crea scurtatura: $_" }

# 5. Launch (hidden) unless suppressed (tests pass -NoLaunch).
if (-not $NoLaunch) { Start-Process -FilePath $ExePath -ArgumentList '--hidden' }

if ($isUpdate) { Write-Host 'Launchpad S Control: actualizat (config pastrat).' }
else           { Write-Host 'Launchpad S Control: instalat.' }
