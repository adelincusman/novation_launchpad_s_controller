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
  it('auto/powershell: classic console (conhost) via the launch helper, tracked', () => {
    const d = fakeDeps();
    const m = new ClaudeInstanceManager('C:\\state', d);
    const cmd = m.buildLaunchCommand({ id: 'grid-0-0', dir: 'D:\\proj', args: '--model opus', label: 'API', terminalCmd: 'powershell' });
    expect(cmd).toContain('start /wait');           // trackable window lifetime
    expect(cmd).toContain('conhost');               // classic console for reliable focus
    expect(cmd).toContain('launch-instance.ps1');   // records the window handle + runs claude
    expect(cmd).toContain('-Id "grid-0-0"');
    expect(cmd).toContain('-Dir "D:\\proj"');
    expect(cmd).toContain('-ClaudeArgs "--model opus"');
    expect(cmd).toContain('-StateDir "C:\\state"');
    expect(cmd).toContain('-Label "API"');
  });

  it('cmd: also uses the conhost launch helper and survives spaced dirs', () => {
    const m = new ClaudeInstanceManager('C:\\state', fakeDeps());
    const cmd = m.buildLaunchCommand({ id: 'grid-0-0', dir: 'D:\\my projects\\foo', args: '', label: 'x', terminalCmd: 'cmd' });
    expect(cmd).toContain('conhost');
    expect(cmd).toContain('launch-instance.ps1');
    expect(cmd).toContain('-Dir "D:\\my projects\\foo"'); // quoted -> spaces survive
  });

  it('wt: best-effort, not conhost, not start /wait (cannot be tracked/focused)', () => {
    const m = new ClaudeInstanceManager('C:\\state', fakeDeps());
    const cmd = m.buildLaunchCommand({ id: 'grid-0-0', dir: 'D:\\p', args: '', label: 'x', terminalCmd: 'wt' });
    expect(cmd).toContain('wt');
    expect(cmd).not.toContain('start /wait');
    expect(cmd).not.toContain('conhost');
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
