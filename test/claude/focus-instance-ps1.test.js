import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ps1 = path.join(here, '..', '..', 'src', 'main', 'claude', 'focus-instance.ps1');
const isWin = process.platform === 'win32';

describe('focus-instance.ps1 helper', () => {
  it('exists and uses reliable window finding + foreground forcing', () => {
    const txt = fs.readFileSync(ps1, 'utf8');
    // Reliable enumeration of background top-level windows (not Get-Process MainWindowTitle):
    expect(txt).toMatch(/EnumWindows/);
    // Foreground-lock workaround so a background caller can raise the window:
    expect(txt).toMatch(/AttachThreadInput/);
    expect(txt).toMatch(/SetForegroundWindow/);
    // Takes an -Id parameter to match the window title.
    expect(txt).toMatch(/\$Id/);
  });

  it.skipIf(!isWin)('parses with no PowerShell syntax errors', () => {
    const probe =
      `$errors=$null;` +
      `[void][System.Management.Automation.Language.Parser]::ParseFile('${ps1}',[ref]$null,[ref]$errors);` +
      `if($errors -and $errors.Count -gt 0){ $errors | ForEach-Object { $_.Message }; exit 1 } else { 'OK' }`;
    const out = execFileSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', probe], { encoding: 'utf8' });
    expect(out).toMatch(/OK/);
  });
});
