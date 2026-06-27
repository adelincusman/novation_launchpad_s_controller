<#
  focus-instance.ps1 — bring an existing instance window to the foreground.

  Invoked hidden by the app (powershell -WindowStyle Hidden -File focus-instance.ps1 -Id <id>).

  Why not Get-Process MainWindowTitle + SetForegroundWindow?
  - Get-Process MainWindowTitle does not reliably report a BACKGROUND window's
    title, so the instance window often is not found when it is not already in
    front. We enumerate all top-level visible windows (EnumWindows) and match the
    title instead.
  - A background process cannot normally raise another window (foreground lock);
    SetForegroundWindow silently fails. We AttachThreadInput to the current
    foreground thread first, which lets the call succeed.
#>
param(
  [Parameter(Mandatory)][string]$Id
)
$ErrorActionPreference = 'SilentlyContinue'

Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class LpFocus {
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc cb, IntPtr l);
  [DllImport("user32.dll")] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool f);
  delegate bool EnumWindowsProc(IntPtr h, IntPtr l);

  static IntPtr Find(string needle) {
    IntPtr res = IntPtr.Zero;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var sb = new StringBuilder(512);
      GetWindowText(h, sb, 512);
      if (sb.ToString().Contains(needle)) { res = h; return false; }
      return true;
    }, IntPtr.Zero);
    return res;
  }

  // 9 = SW_RESTORE
  public static bool Raise(string needle) {
    IntPtr h = Find(needle);
    if (h == IntPtr.Zero) return false;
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

[void][LpFocus]::Raise($Id)
