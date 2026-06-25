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

  it('cmd terminal sets both env vars and runs claude without a broken quote', () => {
    const m = new ClaudeInstanceManager('C:\\state', fakeRunner());
    const cmd = m.buildLaunchCommand({ id: 'grid-0-0', dir: 'D:\\proj', args: '', label: 'x', terminalCmd: 'cmd' });
    expect(cmd).toContain('cmd /k');
    expect(cmd).toContain('CLAUDE_DEV_INSTANCE_ID=grid-0-0');
    expect(cmd).toContain('CLAUDE_DEV_STATE_DIR=C:\\state');
    expect(cmd).toContain('cd /d D:\\proj');
    expect(cmd).toContain('claude');
    expect(cmd).not.toContain('cd /d "'); // dir must NOT be re-quoted (would close /k arg)
  });

  it('wt terminal sets both env vars and runs claude', () => {
    const m = new ClaudeInstanceManager('C:\\state', fakeRunner());
    const cmd = m.buildLaunchCommand({ id: 'grid-0-0', dir: 'D:\\proj', args: '--continue', label: 'x', terminalCmd: 'wt' });
    expect(cmd).toContain('wt new-tab');
    expect(cmd).toContain('CLAUDE_DEV_INSTANCE_ID');
    expect(cmd).toContain('CLAUDE_DEV_STATE_DIR');
    expect(cmd).toContain('claude --continue');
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
