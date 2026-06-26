import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const main = fs.readFileSync(path.join(here, '..', 'src', 'main', 'main.js'), 'utf8');

describe('main process runs as a background tray app', () => {
  it('acquires a single-instance lock', () => {
    expect(main).toMatch(/requestSingleInstanceLock\(\)/);
    expect(main).toMatch(/second-instance/);
  });

  it('creates a system tray from the app icon', () => {
    expect(main).toMatch(/new Tray\(/);
    expect(main).toMatch(/icon\.ico/);
    expect(main).toMatch(/setContextMenu/);
  });

  it('supports a --hidden startup flag', () => {
    expect(main).toMatch(/--hidden/);
  });

  it('hides to tray on window close instead of quitting', () => {
    expect(main).toMatch(/isQuitting/);
    expect(main).toMatch(/\.hide\(\)/);
  });
});
