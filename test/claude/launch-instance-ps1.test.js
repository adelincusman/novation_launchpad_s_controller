import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ps1 = path.join(here, '..', '..', 'src', 'main', 'claude', 'launch-instance.ps1');
const isWin = process.platform === 'win32';

describe('launch-instance.ps1 helper', () => {
  it('records the console window handle, sets env, and runs claude', () => {
    const txt = fs.readFileSync(ps1, 'utf8');
    // Records the real console window handle so focus can raise it later:
    expect(txt).toMatch(/GetConsoleWindow/);
    expect(txt).toMatch(/\.hwnd/);
    // Per-instance env so the hooks report state:
    expect(txt).toMatch(/CLAUDE_DEV_INSTANCE_ID/);
    expect(txt).toMatch(/CLAUDE_DEV_STATE_DIR/);
    // Keeps our label as the window title (stop claude from overwriting it):
    expect(txt).toMatch(/CLAUDE_CODE_DISABLE_TERMINAL_TITLE/);
    expect(txt).toMatch(/WindowTitle\s*=\s*"Launchpad - /);
    // Launches claude in the configured directory:
    expect(txt).toMatch(/Set-Location/);
    expect(txt).toMatch(/claude/);
    // Parameters it accepts:
    expect(txt).toMatch(/\$Id/);
    expect(txt).toMatch(/\$Dir/);
    expect(txt).toMatch(/\$StateDir/);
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
