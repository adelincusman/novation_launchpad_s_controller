import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');

describe('app version is shown in the window title', () => {
  it('main exposes the app version over IPC', () => {
    expect(read('src/main/main.js')).toMatch(/ipcMain\.handle\('app:version',\s*\(\)\s*=>\s*app\.getVersion\(\)\)/);
  });

  it('preload bridges getAppVersion', () => {
    expect(read('src/main/preload.js')).toMatch(/getAppVersion:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('app:version'\)/);
  });

  it('renderer sets the document title to include the version', () => {
    const r = read('src/renderer/renderer.js');
    expect(r).toMatch(/getAppVersion\(\)/);
    expect(r).toMatch(/document\.title\s*=\s*`Launchpad S Control v\$\{v\}`/);
  });
});
