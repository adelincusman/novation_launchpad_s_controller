// test/claude/instance-manager.test.js
import { describe, it, expect, vi } from 'vitest';
import ClaudeInstanceManager from '../../src/main/claude/instance-manager.js';

function fakeRunner() {
  return { spawn: vi.fn() };
}

describe('ClaudeInstanceManager.buildOpenCommand', () => {
  it('invokes the hidden open-instance.ps1 helper with all params', () => {
    const m = new ClaudeInstanceManager('C:\\state', fakeRunner());
    const cmd = m.buildOpenCommand({ id: 'grid-0-0', dir: 'D:\\proj', args: '--model opus', label: 'API', terminalCmd: 'powershell' });
    expect(cmd).toContain('open-instance.ps1');     // delegates to the helper script
    expect(cmd).toMatch(/-WindowStyle\s+Hidden/i);  // wrapper does not flash a window
    expect(cmd).toContain('-Id "grid-0-0"');
    expect(cmd).toContain('-Dir "D:\\proj"');
    expect(cmd).toContain('-ClaudeArgs "--model opus"');
    expect(cmd).toContain('-TerminalCmd "powershell"');
    expect(cmd).toContain('-StateDir "C:\\state"');
    expect(cmd).toContain('-Label "API"');
  });

  it('defaults terminalCmd to auto and tolerates empty args/label', () => {
    const m = new ClaudeInstanceManager('C:\\state', fakeRunner());
    const cmd = m.buildOpenCommand({ id: 'grid-1-1', dir: 'D:\\p' });
    expect(cmd).toContain('-TerminalCmd "auto"');
    expect(cmd).toContain('-ClaudeArgs ""');
    expect(cmd).toContain('-Label ""');
  });
});

describe('ClaudeInstanceManager.open', () => {
  it('sanitizes the pad key into an id and spawns the open command once', () => {
    const r = fakeRunner();
    const m = new ClaudeInstanceManager('C:\\state', r);
    m.open('grid:0,0', { dir: 'D:\\p', args: '', label: 'x', terminalCmd: '' });
    expect(r.spawn).toHaveBeenCalledTimes(1);
    const cmd = r.spawn.mock.calls[0][0];
    expect(cmd).toContain('-Id "grid-0-0"'); // sanitized id used
    expect(cmd).toContain('open-instance.ps1');
  });

  it('sanitizes dangerous characters out of the id', () => {
    const r = fakeRunner();
    const m = new ClaudeInstanceManager('C:\\state', r);
    m.open('../../evil; rm', { dir: 'D:\\p' });
    const cmd = r.spawn.mock.calls[0][0];
    // instanceId() maps every non [A-Za-z0-9_-] char to '-'
    expect(cmd).toContain('-Id "------evil--rm"');
    expect(cmd).not.toMatch(/-Id "[^"]*[./;][^"]*"/); // no path/shell metachars survive
  });

  it('rejects an id that sanitizes to empty', () => {
    const m = new ClaudeInstanceManager('C:\\state', fakeRunner());
    expect(() => m.open('', {})).toThrow(/Invalid instance id/);
  });
});
