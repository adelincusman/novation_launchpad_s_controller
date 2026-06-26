import { describe, it, expect } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ps1 = path.join(here, '..', '..', 'src', 'main', 'claude', 'open-instance.ps1');
const isWin = process.platform === 'win32';

describe('open-instance.ps1 helper', () => {
  it('exists and contains the focus-or-launch branches', () => {
    const txt = fs.readFileSync(ps1, 'utf8');
    // foreground existing window
    expect(txt).toMatch(/SetForegroundWindow/);
    // launch branch when no window found
    expect(txt).toMatch(/Start-Process/);
    // all three terminal kinds handled
    expect(txt).toMatch(/cmd/);
    expect(txt).toMatch(/wt/);
    expect(txt).toMatch(/powershell/);
    // sets the per-instance env so hooks can report state
    expect(txt).toMatch(/CLAUDE_DEV_INSTANCE_ID/);
    expect(txt).toMatch(/CLAUDE_DEV_STATE_DIR/);
  });

  it.skipIf(!isWin)('parses with no PowerShell syntax errors', () => {
    // PowerShell single-quoted strings treat backslash literally — pass the
    // path with its native single backslashes (no JS double-escaping).
    const probe =
      `$errors=$null;` +
      `[void][System.Management.Automation.Language.Parser]::ParseFile('${ps1}',[ref]$null,[ref]$errors);` +
      `if($errors -and $errors.Count -gt 0){ $errors | ForEach-Object { $_.Message }; exit 1 } else { 'OK' }`;
    const out = execFileSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', probe], { encoding: 'utf8' });
    expect(out).toMatch(/OK/);
  });
});
