// test/claude/instance-manager.test.js
import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'events';
import ClaudeInstanceManager from '../../src/main/claude/instance-manager.js';

function fakeChild() {
  const ch = new EventEmitter();
  ch.unref = vi.fn();
  return ch;
}
function fakeDeps() {
  const children = [];
  const spawn = vi.fn(() => { const ch = fakeChild(); children.push(ch); return ch; });
  const files = {};
  const fs = {
    mkdirSync: vi.fn(),
    writeFileSync: vi.fn((p, c) => { files[p] = String(c); }),
    rmSync: vi.fn((p) => { delete files[p]; }),
  };
  return { spawn, fs, children, files };
}

describe('ClaudeInstanceManager.buildLaunchCommand', () => {
  it('auto/powershell: trackable start /wait window with env, title, claude', () => {
    const d = fakeDeps();
    const m = new ClaudeInstanceManager('C:\\state', d);
    const cmd = m.buildLaunchCommand({ id: 'grid-0-0', dir: 'D:\\proj', args: '--model opus', label: 'API', terminalCmd: 'powershell' });
    expect(cmd).toContain('start /wait');
    expect(cmd).toContain('grid-0-0');
    expect(cmd).toContain('D:\\proj');
    expect(cmd).toContain('C:\\state');
    expect(cmd).toContain('claude --model opus');
    expect(cmd.toLowerCase()).toContain('api');
  });

  it('wt: not wrapped in start /wait (cannot be tracked)', () => {
    const m = new ClaudeInstanceManager('C:\\state', fakeDeps());
    const cmd = m.buildLaunchCommand({ id: 'grid-0-0', dir: 'D:\\p', args: '', label: 'x', terminalCmd: 'wt' });
    expect(cmd).toContain('wt');
    expect(cmd).not.toContain('start /wait');
  });

  it('cmd: sets working dir via start /D so spaced paths survive', () => {
    const m = new ClaudeInstanceManager('C:\\state', fakeDeps());
    const cmd = m.buildLaunchCommand({ id: 'grid-0-0', dir: 'D:\\my projects\\foo', args: '', label: 'x', terminalCmd: 'cmd' });
    expect(cmd).toContain('start /wait /D "D:\\my projects\\foo"');
    expect(cmd).toContain('cmd /k');
    expect(cmd).toContain('CLAUDE_DEV_INSTANCE_ID=grid-0-0');
    expect(cmd).not.toContain('cd /d'); // no unquoted cd that would break on spaces
  });
});

describe('ClaudeInstanceManager.open — launch path', () => {
  it('launches when not running: writes done, emits done, tracks the child', () => {
    const d = fakeDeps();
    const m = new ClaudeInstanceManager('C:\\state', d);
    const states = [];
    m.on('state', (e) => states.push(e));
    m.open('grid:0,0', { dir: 'D:\\p', args: '', label: 'x', terminalCmd: 'auto' });
    expect(d.spawn).toHaveBeenCalledTimes(1);
    expect(d.spawn.mock.calls[0][0]).toContain('start /wait'); // launch cmd
    expect(d.fs.writeFileSync).toHaveBeenCalled();             // wrote state
    expect(Object.values(d.files)[0]).toBe('done');            // green baseline
    expect(states).toEqual([{ id: 'grid-0-0', state: 'done' }]);
    expect(m.isRunning('grid:0,0')).toBe(true);
  });

  it('clears state and emits off when the tracked window closes', () => {
    const d = fakeDeps();
    const m = new ClaudeInstanceManager('C:\\state', d);
    const states = [];
    m.on('state', (e) => states.push(e));
    m.open('grid:0,0', { dir: 'D:\\p', args: '', label: 'x', terminalCmd: 'auto' });
    d.children[0].emit('exit', 0, null); // window closed
    expect(states).toContainEqual({ id: 'grid-0-0', state: 'off' });
    expect(d.fs.rmSync).toHaveBeenCalled();
    expect(m.isRunning('grid:0,0')).toBe(false);
  });
});

describe('ClaudeInstanceManager.open — focus path', () => {
  it('focuses (no relaunch) when already running', () => {
    const d = fakeDeps();
    const m = new ClaudeInstanceManager('C:\\state', d);
    m.open('grid:0,0', { dir: 'D:\\p', args: '', label: 'x', terminalCmd: 'auto' }); // launch
    d.spawn.mockClear();
    m.open('grid:0,0', { dir: 'D:\\p', args: '', label: 'x', terminalCmd: 'auto' }); // running -> focus
    expect(d.spawn).toHaveBeenCalledTimes(1);
    const cmd = d.spawn.mock.calls[0][0];
    expect(cmd).toContain('focus-instance.ps1'); // delegates to the reliable focus helper
    expect(cmd).toContain('-Id "grid-0-0"');
  });

  it('a focus spawn is never tracked (its exit does not emit off)', () => {
    const d = fakeDeps();
    const m = new ClaudeInstanceManager('C:\\state', d);
    m.open('grid:0,0', { dir: 'D:\\p', args: '', label: 'x', terminalCmd: 'auto' }); // launch -> children[0] tracked
    m.open('grid:0,0', { dir: 'D:\\p', args: '', label: 'x', terminalCmd: 'auto' }); // running -> focus -> children[1]
    const states = [];
    m.on('state', (e) => states.push(e));
    d.children[1].emit('exit', 0, null); // focus child closes
    expect(states).not.toContainEqual({ id: 'grid-0-0', state: 'off' });
    expect(m.isRunning('grid:0,0')).toBe(true); // still tracked via children[0]
  });
});

describe('ClaudeInstanceManager — wt is fire-and-forget', () => {
  it('does not track wt launches', () => {
    const d = fakeDeps();
    const m = new ClaudeInstanceManager('C:\\state', d);
    m.open('grid:0,0', { dir: 'D:\\p', args: '', label: 'x', terminalCmd: 'wt' });
    expect(m.isRunning('grid:0,0')).toBe(false); // not tracked
    expect(Object.values(d.files)[0]).toBe('done'); // green baseline still fires
  });
});

describe('ClaudeInstanceManager.open — validation', () => {
  it('rejects an id that sanitizes to empty', () => {
    const m = new ClaudeInstanceManager('C:\\state', fakeDeps());
    expect(() => m.open('', {})).toThrow(/Invalid instance id/);
  });
});
