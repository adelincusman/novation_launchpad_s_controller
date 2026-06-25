// test/action-executor.test.js
import { describe, it, expect, vi } from 'vitest';
import ActionExecutor from '../src/main/action-executor.js';

function fakeKeyboard() {
  return {
    type: vi.fn().mockResolvedValue(undefined),
    Key: { F5: 'F5', LeftControl: 'Ctrl', C: 'C', LeftShift: 'Shift', LeftAlt: 'Alt', LeftSuper: 'Meta' },
  };
}

describe('ActionExecutor.tapKey', () => {
  it('types a single key', async () => {
    const kb = fakeKeyboard();
    const exec = new ActionExecutor(kb);
    await exec.tapKey('F5');
    expect(kb.type).toHaveBeenCalledWith('F5');
  });

  it('types a key with modifiers in order', async () => {
    const kb = fakeKeyboard();
    const exec = new ActionExecutor(kb);
    await exec.tapKey('Ctrl+C');
    expect(kb.type).toHaveBeenCalledWith('Ctrl', 'C');
  });

  it('does not throw when the keyboard backend fails', async () => {
    const kb = fakeKeyboard();
    kb.type.mockRejectedValueOnce(new Error('no display'));
    const exec = new ActionExecutor(kb);
    await expect(exec.tapKey('F5')).resolves.toBeUndefined();
  });

  it('ignores an unknown key spec without throwing', async () => {
    const kb = fakeKeyboard();
    const exec = new ActionExecutor(kb);
    await expect(exec.tapKey('Nope+Zzz')).resolves.toBeUndefined();
    expect(kb.type).not.toHaveBeenCalled();
  });
});

describe('ActionExecutor.typeText', () => {
  it('types the whole string', async () => {
    const kb = fakeKeyboard();
    const exec = new ActionExecutor(kb);
    await exec.typeText('Salut');
    expect(kb.type).toHaveBeenCalledWith('Salut');
  });

  it('does not throw when the backend fails', async () => {
    const kb = fakeKeyboard();
    kb.type.mockRejectedValueOnce(new Error('no display'));
    const exec = new ActionExecutor(kb);
    await expect(exec.typeText('x')).resolves.toBeUndefined();
  });
});
