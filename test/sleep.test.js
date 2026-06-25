// test/sleep.test.js
import { describe, it, expect, vi } from 'vitest';
import sleep from '../src/main/sleep.js';

describe('sleep', () => {
  it('resolves after the given delay', async () => {
    vi.useFakeTimers();
    let done = false;
    const p = sleep(100).then(() => { done = true; });
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    await p;
    expect(done).toBe(true);
    vi.useRealTimers();
  });
});
