// test/claude/instance-manager.test.js
import { describe, it, expect, vi } from 'vitest';
import ClaudeInstanceManager from '../../src/main/claude/instance-manager.js';

function fakeRunner() {
  return { spawn: vi.fn(), running: vi.fn(() => false), _live: new Set() };
}

describe('ClaudeInstanceManager.buildLaunchCommand', () => {
  it('includes title, env id+dir, cwd and claude args', () => {
    const m = new ClaudeInstanceManager('C:\\state', fakeRunner());
    const cmd = m.buildLaunchCommand({ id: 'grid-0-0', dir: 'D:\\proj', args: '--model opus', label: 'API', terminalCmd: 'powershell' });
    expect(cmd).toContain('grid-0-0');             // id (env + title)
    expect(cmd).toContain('D:\\proj');             // cwd
    expect(cmd).toContain('C:\\state');            // state dir env
    expect(cmd).toContain('claude --model opus');  // the command
    expect(cmd.toLowerCase()).toContain('api');    // label in title
  });
});

describe('ClaudeInstanceManager.buildFocusCommand', () => {
  it('targets the window by id and calls SetForegroundWindow', () => {
    const m = new ClaudeInstanceManager('C:\\state', fakeRunner());
    const cmd = m.buildFocusCommand('grid-0-0');
    expect(cmd).toContain('grid-0-0');
    expect(cmd).toContain('SetForegroundWindow');
  });
});

describe('launch / focus / isRunning', () => {
  it('launch spawns the launch command', () => {
    const r = fakeRunner();
    const m = new ClaudeInstanceManager('C:\\state', r);
    m.launch('grid:0,0', { dir: 'D:\\p', args: '', label: 'x', terminalCmd: '' });
    expect(r.spawn).toHaveBeenCalledTimes(1);
    expect(r.spawn.mock.calls[0][0]).toContain('grid-0-0'); // sanitized id used
  });
  it('focus spawns the focus command', () => {
    const r = fakeRunner();
    const m = new ClaudeInstanceManager('C:\\state', r);
    m.focus('grid-0-0');
    expect(r.spawn.mock.calls[0][0]).toContain('SetForegroundWindow');
  });
  it('isRunning delegates to the runner', () => {
    const r = fakeRunner(); r.running = vi.fn(() => true);
    expect(new ClaudeInstanceManager('C:\\state', r).isRunning('x')).toBe(true);
  });
});
