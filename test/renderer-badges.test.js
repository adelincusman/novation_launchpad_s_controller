import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');
const renderer = read('src/renderer/renderer.js');
const preload = read('src/main/preload.js');
const css = read('src/renderer/styles.css');

describe('pad mapping badges are wired', () => {
  it('preload exposes badgeGlyph from the shared helper', () => {
    expect(preload).toMatch(/badge-glyph/);
    expect(preload).toMatch(/badgeGlyph:/);
  });

  it('renderer defines and uses repaintBadges', () => {
    expect(renderer).toMatch(/function repaintBadges\(/);
    const assigns = (renderer.match(/activeProfile = /g) || []).length;
    const calls = (renderer.match(/repaintBadges\(\)/g) || []).length;
    expect(calls).toBeGreaterThanOrEqual(assigns);
  });

  it('renderer paints a pad-badge element via window.api.badgeGlyph', () => {
    expect(renderer).toMatch(/pad-badge/);
    expect(renderer).toMatch(/window\.api\.badgeGlyph/);
  });

  it('css styles .pad-badge and makes .btn a positioning anchor', () => {
    expect(css).toMatch(/\.pad-badge\s*\{/);
    expect(css).toMatch(/\.btn[^{]*\{[^}]*position:\s*relative/s);
  });
});
