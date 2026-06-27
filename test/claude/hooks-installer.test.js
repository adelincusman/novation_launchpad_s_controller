import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import ClaudeHooksInstaller from '../../src/main/claude/hooks-installer.js';

let dir, settings;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-hi-')); settings = path.join(dir, 'settings.json'); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const read = () => JSON.parse(fs.readFileSync(settings, 'utf8'));
const managed = (entries) => entries.filter((e) => e._launchpadManaged);

describe('ClaudeHooksInstaller.ensure', () => {
  it('adds the managed hooks when settings is missing', () => {
    new ClaudeHooksInstaller(settings, 'C:\\app\\writer.js').ensure();
    const h = read().hooks;
    expect(managed(h.UserPromptSubmit)).toHaveLength(1);
    expect(managed(h.PreToolUse)).toHaveLength(1);
    expect(managed(h.PostToolUse)).toHaveLength(1);
    expect(managed(h.PermissionRequest)).toHaveLength(1);
    expect(managed(h.Stop)).toHaveLength(1);
    expect(JSON.stringify(h.Stop)).toContain('done');
    expect(JSON.stringify(h.PreToolUse)).toContain('working');
    // PostToolUse restores "working" after an approved permission (PreToolUse
    // does not fire again) — the fix for the pad staying red.
    expect(JSON.stringify(h.PostToolUse)).toContain('working');
    // the command passes the event name (2nd arg) so the writer can log it
    expect(JSON.stringify(h.PostToolUse)).toContain('working PostToolUse');
  });

  it('is idempotent (twice -> one managed entry per event)', () => {
    const inst = new ClaudeHooksInstaller(settings, 'C:\\app\\writer.js');
    inst.ensure(); inst.ensure();
    const h = read().hooks;
    expect(managed(h.UserPromptSubmit)).toHaveLength(1);
    expect(managed(h.Stop)).toHaveLength(1);
  });

  it('preserves existing user hooks on the same events', () => {
    fs.writeFileSync(settings, JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] } }));
    new ClaudeHooksInstaller(settings, 'C:\\app\\writer.js').ensure();
    const h = read().hooks;
    expect(JSON.stringify(h.Stop)).toContain('echo mine'); // user entry kept
    expect(managed(h.Stop)).toHaveLength(1);                // plus our managed one
  });

  it('returns false and does not throw on an unwritable path', () => {
    const inst = new ClaudeHooksInstaller(path.join(dir, 'nope', 'deep', 'x.json'), 'C:\\app\\writer.js');
    // parent dir does not exist and we do not create arbitrary trees for the settings file
    expect(inst.ensure()).toBe(false);
  });
});
