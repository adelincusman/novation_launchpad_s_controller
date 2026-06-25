import { describe, it, expect, vi, beforeEach } from 'vitest';
import registry from '../../src/main/actions/index.js';

const ACTIVE = { r: 3, g: 3 };
const IDLE = { r: 0, g: 3 };

// sleep is injected via ctx (like executor/launcher), so no module mocking is
// needed and the codebase stays CommonJS.
function makeCtx(steps, state = {}) {
  return {
    setLed: vi.fn(),
    executor: { tapKey: vi.fn().mockResolvedValue(undefined), typeText: vi.fn().mockResolvedValue(undefined) },
    sleep: vi.fn().mockResolvedValue(undefined),
    state,
    params: { steps, activeColor: ACTIVE, color: IDLE },
  };
}

beforeEach(() => { vi.clearAllMocks(); });

describe('runMacro', () => {
  it('idleColor returns its color', () => {
    expect(registry.runMacro.idleColor({ color: IDLE })).toEqual(IDLE);
  });

  it('runs steps in order: key, text, delay', async () => {
    const ctx = makeCtx([
      { kind: 'key', value: 'Ctrl+C' },
      { kind: 'text', value: 'hi' },
      { kind: 'delay', value: 50 },
    ]);
    await registry.runMacro.onPress(ctx);
    expect(ctx.executor.tapKey).toHaveBeenCalledWith('Ctrl+C');
    expect(ctx.executor.typeText).toHaveBeenCalledWith('hi');
    expect(ctx.sleep).toHaveBeenCalledWith(50);
  });

  it('lights activeColor at start and idle color at end', async () => {
    const ctx = makeCtx([{ kind: 'key', value: 'A' }]);
    await registry.runMacro.onPress(ctx);
    expect(ctx.setLed).toHaveBeenNthCalledWith(1, ACTIVE);
    expect(ctx.setLed).toHaveBeenLastCalledWith(IDLE);
  });

  it('ignores a press while already running', async () => {
    const ctx = makeCtx([{ kind: 'key', value: 'A' }], { running: true });
    await registry.runMacro.onPress(ctx);
    expect(ctx.executor.tapKey).not.toHaveBeenCalled();
  });

  it('resets running and idle color even if a step throws', async () => {
    const ctx = makeCtx([{ kind: 'key', value: 'A' }]);
    ctx.executor.tapKey.mockRejectedValueOnce(new Error('device gone'));
    await registry.runMacro.onPress(ctx);
    expect(ctx.state.running).toBe(false);
    expect(ctx.setLed).toHaveBeenLastCalledWith(IDLE);
  });

  it('skips an unknown step kind and runs the rest', async () => {
    const ctx = makeCtx([{ kind: 'bogus', value: 1 }, { kind: 'key', value: 'B' }]);
    await registry.runMacro.onPress(ctx);
    expect(ctx.executor.tapKey).toHaveBeenCalledWith('B');
  });
});
