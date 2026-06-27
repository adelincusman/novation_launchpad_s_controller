<#
  focus-instance.ps1 — raise an instance window by its recorded handle.

  Invoked hidden by the app:
    powershell -WindowStyle Hidden -File focus-instance.ps1 -Id <id> -StateDir <dir>

  launch-instance.ps1 recorded the console window handle to <StateDir>/<Id>.hwnd
  at launch. We raise that exact window — claude renames the title, so matching by
  title is unreliable; the handle is stable for the window's lifetime.

  A background process cannot normally raise another window (foreground lock), so
  we AttachThreadInput to the current foreground thread before SetForegroundWindow.
#>
param(
  [Parameter(Mandatory)][string]$Id,
  [Parameter(Mandatory)][string]$StateDir
)
$ErrorActionPreference = 'SilentlyContinue'

$hwndFile = Join-Path $StateDir "$Id.hwnd"
if (-not (Test-Path $hwndFile)) { return }
$raw = (Get-Content -Path $hwndFile -Raw).Trim()
if (-not $raw) { return }

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class LpRaise {
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool f);
  // 9 = SW_RESTORE
  public static bool Raise(IntPtr h) {
    if (!IsWindow(h)) return false;
    IntPtr fg = GetForegroundWindow();
    uint ft = GetWindowThreadProcessId(fg, IntPtr.Zero);
    uint ct = GetCurrentThreadId();
    AttachThreadInput(ct, ft, true);
    ShowWindow(h, 9);
    bool r = SetForegroundWindow(h);
    AttachThreadInput(ct, ft, false);
    return r;
  }
}
"@

[void][LpRaise]::Raise([IntPtr][int64]$raw)
