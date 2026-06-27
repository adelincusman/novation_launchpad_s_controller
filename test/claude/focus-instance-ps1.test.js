import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ps1 = path.join(here, '..', '..', 'src', 'main', 'claude', 'focus-instance.ps1');
const isWin = process.platform === 'win32';

describe('focus-instance.ps1 helper', () => {
  it('raises the window by its recorded handle, past the foreground lock', () => {
    const txt = fs.readFileSync(ps1, 'utf8');
    // Reads the handle recorded at launch (title matching is unreliable: claude renames it):
    expect(txt).toMatch(/\.hwnd/);
    expect(txt).toMatch(/\$StateDir/);
    expect(txt).toMatch(/\$Id/);
    // Foreground-lock workaround + actual raise:
    expect(txt).toMatch(/AttachThreadInput/);
    expect(txt).toMatch(/SetForegroundWindow/);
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
