<#
  open-instance.ps1 — focus an existing Claude instance window or launch a new one.

  Invoked hidden by the app (powershell -WindowStyle Hidden -File open-instance.ps1 ...).
  If a window whose title contains the instance id already exists, it is brought
  to the foreground. Otherwise claude is launched in the chosen terminal. This
  makes pressing the pad idempotent regardless of stale liveness tracking: after
  you close the claude window, pressing again relaunches it (no flashing console).
#>
param(
  [Parameter(Mandatory)][string]$Id,
  [string]$Label = '',
  [Parameter(Mandatory)][string]$Dir,
  [string]$ClaudeArgs = '',
  [string]$TerminalCmd = 'auto',
  [Parameter(Mandatory)][string]$StateDir
)
$ErrorActionPreference = 'SilentlyContinue'

$labelPart = if ($Label) { $Label } else { $Id }
$title = "Launchpad - $labelPart - $Id"

# 1. Try to foreground an existing window whose title carries this instance id.
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class LpWin {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
}
'@
$existing = Get-Process |
  Where-Object { $_.MainWindowTitle -like "*$Id*" } |
  Select-Object -First 1
if ($existing) {
  [LpWin]::ShowWindow($existing.MainWindowHandle, 9) | Out-Null   # 9 = SW_RESTORE
  [LpWin]::SetForegroundWindow($existing.MainWindowHandle) | Out-Null
  return
}

# 2. No window found → launch claude in the requested terminal.
$claude = "claude $ClaudeArgs".Trim()

# Inner PowerShell payload: the backtick-escaped `$host / `$env stay literal so
# the NEW shell evaluates them; $title/$Id/$StateDir/$Dir/$claude are expanded here.
$ps = "`$host.UI.RawUI.WindowTitle='$title';`$env:CLAUDE_DEV_INSTANCE_ID='$Id';`$env:CLAUDE_DEV_STATE_DIR='$StateDir';Set-Location -LiteralPath '$Dir';$claude"

switch ($TerminalCmd.ToLower()) {
  'cmd' {
    $kk = "title $title && set ""CLAUDE_DEV_INSTANCE_ID=$Id"" && set ""CLAUDE_DEV_STATE_DIR=$StateDir"" && cd /d ""$Dir"" && $claude"
    Start-Process cmd -ArgumentList '/k', $kk
  }
  'wt' {
    Start-Process wt -ArgumentList 'new-tab', '--title', $title, '-d', $Dir, 'powershell', '-NoExit', '-Command', $ps
  }
  default {
    # auto / powershell: a dedicated PowerShell window that stays open (-NoExit)
    Start-Process powershell -ArgumentList '-NoExit', '-Command', $ps
  }
}
