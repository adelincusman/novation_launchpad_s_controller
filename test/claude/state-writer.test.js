import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { writeState } from '../../src/main/claude/state-writer.js';

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-sw-')); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

describe('writeState', () => {
  it('writes the state word to <dir>/<id>.state when env is set', () => {
    const out = writeState({ CLAUDE_DEV_INSTANCE_ID: 'grid-0-0', CLAUDE_DEV_STATE_DIR: dir }, 'working', fs);
    expect(out).toBe(path.join(dir, 'grid-0-0.state'));
    expect(fs.readFileSync(out, 'utf8').trim()).toBe('working');
  });
  it('is a no-op when the instance id env is absent', () => {
    const out = writeState({ CLAUDE_DEV_STATE_DIR: dir }, 'working', fs);
    expect(out).toBeNull();
    expect(fs.readdirSync(dir)).toEqual([]);
  });
  it('is a no-op when the state dir env is absent', () => {
    expect(writeState({ CLAUDE_DEV_INSTANCE_ID: 'x' }, 'done', fs)).toBeNull();
  });

  it('appends a trace line (timestamp, id, event, word) to state.log', () => {
    writeState({ CLAUDE_DEV_INSTANCE_ID: 'grid-1-0', CLAUDE_DEV_STATE_DIR: dir }, 'waiting', fs, 'PermissionRequest');
    const log = fs.readFileSync(path.join(dir, 'state.log'), 'utf8').trim();
    expect(log).toMatch(/\[grid-1-0\] PermissionRequest -> waiting/);
    expect(log).toMatch(/^\d{4}-\d{2}-\d{2}T/); // ISO timestamp
  });
});
