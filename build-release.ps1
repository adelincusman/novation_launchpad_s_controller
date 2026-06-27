#!/usr/bin/env pwsh
<#
  build-release.ps1 — build the Launchpad S Control release bundle.

  Steps:
    1. electron-builder --dir            -> dist/win-unpacked (app + native deps)
    2. assemble release/LaunchpadSControl = app + install.ps1 + uninstall.ps1 + README
    3. zip                               -> release/LaunchpadSControl.zip

  Usage:
    pwsh -ExecutionPolicy Bypass -File build-release.ps1
    pwsh -File build-release.ps1 -SkipBuild   # reuse an existing dist/win-unpacked

  Needs node/npm on PATH. No C++/Python toolchain required — the native deps
  ship N-API prebuilds and electron-builder is configured with npmRebuild:false.
#>
[CmdletBinding()]
param(
  [switch]$SkipBuild,
  # Version bump applied before a full build. Omit to be prompted interactively.
  # Use 'none' (or -SkipBuild) to skip the bump.
  [ValidateSet('patch', 'minor', 'major', 'none')][string]$Bump
)
$ErrorActionPreference = 'Stop'

$Repo         = Split-Path -Parent $PSCommandPath
$Unpacked     = Join-Path $Repo 'dist\win-unpacked'
$InstallerDir = Join-Path $Repo 'installer'
$Readme       = Join-Path $InstallerDir 'README-release.md'
$BundleDir    = Join-Path $Repo 'release\LaunchpadSControl'
$Zip          = Join-Path $Repo 'release\LaunchpadSControl.zip'

Push-Location $Repo
try {
  if (-not $SkipBuild) {
    # Version bump (baked into the build). -SkipBuild reuses the old dist, so we
    # only bump on a full build. Prompt when -Bump is not supplied.
    $level = $Bump
    if (-not $level) {
      $ans = Read-Host 'Bump versiune? [patch/minor/major/skip] (patch)'
      $level = if ([string]::IsNullOrWhiteSpace($ans)) { 'patch' } else { $ans.Trim().ToLower() }
      if ($level -eq 'skip') { $level = 'none' }
    }
    if ($level -in 'patch', 'minor', 'major') {
      Write-Host "> npm version $level (no git tag)" -ForegroundColor Cyan
      & npm version $level --no-git-tag-version
      if ($LASTEXITCODE -ne 0) { throw "npm version failed (exit code $LASTEXITCODE)" }
    } else {
      Write-Host '> skipping version bump' -ForegroundColor Yellow
    }

    Write-Host '> electron-builder --dir' -ForegroundColor Cyan
    & npx electron-builder --dir
    if ($LASTEXITCODE -ne 0) { throw "electron-builder failed (exit code $LASTEXITCODE)" }
  } else {
    Write-Host '> skipping build + version bump (reusing dist/win-unpacked)' -ForegroundColor Yellow
  }

  if (-not (Test-Path $Unpacked)) { throw "Build output not found: $Unpacked (run without -SkipBuild)" }

  Write-Host '> assembling release bundle' -ForegroundColor Cyan
  New-Item -ItemType Directory -Force -Path $BundleDir | Out-Null
  # Clear previous contents (not the folder itself, which tolerates the bundle
  # dir being open in Explorer or being a shell's current directory).
  Get-ChildItem -Path $BundleDir -Force | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
  Copy-Item -Path (Join-Path $Unpacked '*') -Destination $BundleDir -Recurse -Force
  Copy-Item -Path (Join-Path $InstallerDir 'install.ps1')   -Destination $BundleDir -Force
  Copy-Item -Path (Join-Path $InstallerDir 'uninstall.ps1') -Destination $BundleDir -Force
  Copy-Item -Path $Readme -Destination (Join-Path $BundleDir 'README-release.md') -Force

  Write-Host '> zipping' -ForegroundColor Cyan
  if (Test-Path $Zip) { Remove-Item $Zip -Force }
  Compress-Archive -Path (Join-Path $BundleDir '*') -DestinationPath $Zip -Force

  $size = [math]::Round((Get-Item $Zip).Length / 1MB, 1)
  Write-Host "OK Release: $Zip ($size MB)" -ForegroundColor Green
} finally {
  Pop-Location
}
