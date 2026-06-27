<#
  launch-instance.ps1 — start a claude instance in a classic console and record
  its window handle so the app can reliably raise it later.

  Run inside a conhost-hosted PowerShell:
    conhost powershell -NoExit -File launch-instance.ps1 -Id <id> -Dir <dir> ...

  claude overwrites the console title at startup, and (under Windows Terminal)
  the shell cannot reach the visible window at all. To make focus reliable we
  force a classic console (conhost) and record THIS console's window handle
  (GetConsoleWindow) to <StateDir>/<Id>.hwnd before claude runs. The app's focus
  command reads that handle and raises the window by handle — no title needed.
#>
param(
  [Parameter(Mandatory)][string]$Id,
  [Parameter(Mandatory)][string]$Dir,
  [string]$ClaudeArgs = '',
  [string]$Label = '',
  [Parameter(Mandatory)][string]$StateDir
)
$ErrorActionPreference = 'SilentlyContinue'

Add-Type 'using System;using System.Runtime.InteropServices;public class LpCon{[DllImport("kernel32.dll")]public static extern IntPtr GetConsoleWindow();}'

# Record this console window's handle so focus can raise it by handle later.
New-Item -ItemType Directory -Force -Path $StateDir | Out-Null
$hwnd = [LpCon]::GetConsoleWindow()
Set-Content -Path (Join-Path $StateDir "$Id.hwnd") -Value ([int64]$hwnd).ToString()

$labelPart = if ($Label) { $Label } else { $Id }
# Stop claude from overwriting the title so our label stays visible.
$env:CLAUDE_CODE_DISABLE_TERMINAL_TITLE = '1'
$host.UI.RawUI.WindowTitle = "Launchpad - $labelPart"
$env:CLAUDE_DEV_INSTANCE_ID = $Id
$env:CLAUDE_DEV_STATE_DIR = $StateDir
Set-Location -LiteralPath $Dir

$claudeArgsLine = "claude $ClaudeArgs".Trim()
Invoke-Expression $claudeArgsLine
