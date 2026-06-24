import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const rendererSrc = fs.readFileSync(
  path.join(here, '..', 'src', 'renderer', 'renderer.js'),
  'utf8',
);

// Electron's renderer does NOT support window.prompt() — it throws
// "prompt() is not supported". window.confirm()/alert() are supported but we
// replace them too for a consistent in-app modal. Guard against regressions:
// no native prompt(/confirm( calls should remain (our helpers are uiPrompt/uiConfirm).
describe('renderer uses no unsupported native dialogs', () => {
  it('does not call native prompt()', () => {
    expect(rendererSrc).not.toMatch(/\bprompt\(/);
  });

  it('does not call native confirm()', () => {
    expect(rendererSrc).not.toMatch(/\bconfirm\(/);
  });
});
