// src/main/claude/instance-manager.js
const instanceId = require('./instance-id');

class ClaudeInstanceManager {
  constructor(stateDir, runner) {
    this.stateDir = stateDir;
    this.runner = runner;
  }

  _title(id, label) { return `Launchpad - ${label || id} - ${id}`; }

  buildLaunchCommand({ id, dir, args, label, terminalCmd }) {
    const title = this._title(id, label);
    const claude = `claude ${args || ''}`.trim();
    const term = (terminalCmd || 'auto').toLowerCase();
    // PowerShell payload: set env, set window title, cd, run claude (window stays open).
    const ps =
      `$host.UI.RawUI.WindowTitle='${title}';` +
      `$env:CLAUDE_DEV_INSTANCE_ID='${id}';` +
      `$env:CLAUDE_DEV_STATE_DIR='${this.stateDir}';` +
      `Set-Location -Path '${dir}';` +
      `${claude}`;
    if (term === 'cmd') {
      // Use `set "VAR=val"` form and leave dir unquoted so the inner `"` does not
      // close the outer `cmd /k "..."` argument prematurely (dir is trusted local input).
      return `start "" cmd /k "title ${title} && set "CLAUDE_DEV_INSTANCE_ID=${id}" && set "CLAUDE_DEV_STATE_DIR=${this.stateDir}" && cd /d ${dir} && ${claude}"`;
    }
    if (term === 'wt') {
      return `wt new-tab --title "${title}" -d "${dir}" powershell -NoExit -Command "${ps}"`;
    }
    // auto / powershell: own PowerShell window
    return `start "" powershell -NoExit -Command "${ps}"`;
  }

  buildFocusCommand(id) {
    // Find a window whose title contains the id, then SetForegroundWindow on it.
    return [
      'powershell -NoProfile -Command "',
      'Add-Type \'using System;using System.Runtime.InteropServices;public class W{[DllImport(\\"user32.dll\\")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport(\\"user32.dll\\")]public static extern bool ShowWindow(IntPtr h,int n);}\';',
      `$p=Get-Process | Where-Object { $_.MainWindowTitle -like '*${id}*' } | Select-Object -First 1;`,
      'if($p){ [W]::ShowWindow($p.MainWindowHandle,9); [W]::SetForegroundWindow($p.MainWindowHandle) }"',
    ].join('');
  }

  launch(padKeyOrId, params) {
    const id = instanceId(padKeyOrId);
    if (!/^[\w-]+$/.test(id)) throw new Error(`Invalid instance id: ${id}`);
    if (this.runner._live) this.runner._live.add(id);
    this.runner.spawn(this.buildLaunchCommand({ id, ...params }));
  }

  focus(id) { this.runner.spawn(this.buildFocusCommand(instanceId(id))); }

  isRunning(id) { return this.runner.running(instanceId(id)); }
}

module.exports = ClaudeInstanceManager;
