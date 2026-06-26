import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');
const preload = read('src/main/preload.js');
const main = read('src/main/main.js');

// Regression guard for the badge bug: a sandboxed Electron preload (the default
// since Electron 20) can only `require('electron')` and a few Node built-ins —
// it CANNOT require local app modules. Doing so throws "module not found",
// which crashes the preload before contextBridge runs, leaving window.api
// undefined and breaking the entire renderer (hardware, profiles, mappings,
// animations). If preload requires a local module, the renderer MUST be
// unsandboxed (sandbox: false) so that require works.
describe('preload local requires require an unsandboxed renderer', () => {
  it('main sets sandbox:false whenever preload requires a local module', () => {
    const requiresLocalModule = /require\(\s*['"]\.\.?\//.test(preload);
    if (requiresLocalModule) {
      expect(main).toMatch(/sandbox:\s*false/);
    }
  });
});
