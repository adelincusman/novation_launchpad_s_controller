// test/sleep.test.js
import { describe, it, expect, vi, afterEach } from 'vitest';
import sleep from '../src/main/sleep.js';

afterEach(() => vi.useRealTimers());

describe('sleep', () => {
  it('resolves after the given delay', async () => {
    vi.useFakeTimers();
    let done = false;
    const p = sleep(100).then(() => { done = true; });
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    await p;
    expect(done).toBe(true);
  });
});
