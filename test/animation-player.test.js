import { describe, it, expect, vi } from 'vitest';
import AnimationPlayer from '../src/main/animation-player.js';

const G = { r: 0, g: 3 };
function frame(durationMs = 10) {
  return { grid: Array.from({ length: 64 }, () => ({ ...G })), durationMs };
}
function fakeDevice() {
  return { setPad: vi.fn() };
}

describe('AnimationPlayer', () => {
  it('paints every cell of each frame in order, once, for a non-loop animation', async () => {
    const device = fakeDevice();
    const sleep = vi.fn().mockResolvedValue(undefined);
    const onDone = vi.fn();
    const player = new AnimationPlayer(device, sleep);
    await player.play({ name: 'a', loop: false, frames: [frame(), frame()] }, onDone);
    expect(device.setPad).toHaveBeenCalledTimes(128); // 2 frames × 64 cells
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('maps grid index to (x, y): index 9 → (1, 1)', async () => {
    const device = fakeDevice();
    const sleep = vi.fn().mockResolvedValue(undefined);
    const grid = Array.from({ length: 64 }, () => ({ r: 0, g: 0 }));
    grid[9] = { r: 3, g: 0 };
    await new AnimationPlayer(device, sleep).play({ loop: false, frames: [{ grid, durationMs: 5 }] });
    expect(device.setPad).toHaveBeenCalledWith(1, 1, { r: 3, g: 0 });
  });

  it('loops until stop() is called', async () => {
    const device = fakeDevice();
    const player = new AnimationPlayer(device, null);
    let calls = 0;
    // sleep stops the player after 3 frames
    player.sleep = vi.fn(async () => { if (++calls >= 3) player.stop(); });
    const onDone = vi.fn();
    await player.play({ loop: true, frames: [frame(), frame()] }, onDone);
    expect(calls).toBe(3);
    expect(onDone).not.toHaveBeenCalled(); // stopped, not natural completion
  });

  it('stops mid-run without painting further frames', async () => {
    const device = fakeDevice();
    const player = new AnimationPlayer(device, null);
    player.sleep = vi.fn(async () => { player.stop(); });
    await player.play({ loop: false, frames: [frame(), frame(), frame()] });
    expect(device.setPad).toHaveBeenCalledTimes(64); // only the first frame painted
  });

  it('does nothing for an empty frames array', async () => {
    const device = fakeDevice();
    const onDone = vi.fn();
    await new AnimationPlayer(device, vi.fn()).play({ loop: false, frames: [] }, onDone);
    expect(device.setPad).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1); // empty non-loop completes naturally
  });

  it('does not hang on an empty looping animation', async () => {
    const device = fakeDevice();
    const onDone = vi.fn();
    // would loop forever without the empty-frames guard; resolving means no hang
    await new AnimationPlayer(device, vi.fn()).play({ loop: true, frames: [] }, onDone);
    expect(device.setPad).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('paints OFF for missing cells in a short grid, does not throw', async () => {
    const device = fakeDevice();
    const sleep = vi.fn().mockResolvedValue(undefined);
    const player = new AnimationPlayer(device, sleep);
    // grid has only 1 entry; the remaining 63 cells should be painted as OFF
    const shortFrame = { grid: [{ r: 3, g: 0 }], durationMs: 5 };
    await player.play({ loop: false, frames: [shortFrame] });
    expect(device.setPad).toHaveBeenCalledTimes(64);
    // cell 0 uses the provided color
    expect(device.setPad).toHaveBeenCalledWith(0, 0, { r: 3, g: 0 });
    // a high-index missing cell is painted OFF
    expect(device.setPad).toHaveBeenCalledWith(7, 7, { r: 0, g: 0 });
  });
});
