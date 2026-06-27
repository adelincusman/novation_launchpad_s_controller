import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ps1 = path.join(here, '..', 'build-release.ps1');
const isWin = process.platform === 'win32';

describe('build-release.ps1', () => {
  it('builds, assembles the bundle (app + scripts + README), and zips', () => {
    const txt = fs.readFileSync(ps1, 'utf8');
    expect(txt).toMatch(/electron-builder --dir/);
    expect(txt).toMatch(/install\.ps1/);
    expect(txt).toMatch(/uninstall\.ps1/);
    expect(txt).toMatch(/README-release\.md/);
    expect(txt).toMatch(/Compress-Archive/);
    expect(txt).toMatch(/LaunchpadSControl\.zip/);
    expect(txt).toMatch(/-SkipBuild/); // reuse-existing-build option
  });

  it('bumps the version before a full build (prompt + -Bump param)', () => {
    const txt = fs.readFileSync(ps1, 'utf8');
    expect(txt).toMatch(/npm version/);              // performs the bump
    expect(txt).toMatch(/--no-git-tag-version/);     // package.json only, no tag
    expect(txt).toMatch(/\$Bump/);                   // override param
    expect(txt).toMatch(/Read-Host/);                // interactive prompt when omitted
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
