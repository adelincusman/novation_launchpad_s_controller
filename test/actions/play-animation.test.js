import { describe, it, expect, vi } from 'vitest';
import registry from '../../src/main/actions/index.js';

const GREEN = { r: 0, g: 3 };

describe('playAnimation', () => {
  it('idleColor returns its color', () => {
    expect(registry.playAnimation.idleColor({ animation: 'Wave', color: GREEN })).toEqual(GREEN);
  });

  it('resolves the animation by name and starts it on press', () => {
    const anim = { name: 'Wave', frames: [{}] };
    const animations = { get: vi.fn(() => anim) };
    const engine = { playAnimation: vi.fn() };
    const setLed = vi.fn();
    registry.playAnimation.onPress({ setLed, engine, animations, params: { animation: 'Wave', color: GREEN }, state: {} });
    expect(animations.get).toHaveBeenCalledWith('Wave');
    expect(engine.playAnimation).toHaveBeenCalledWith(anim);
    expect(setLed).toHaveBeenCalledWith(GREEN);
  });

  it('does not start anything when the animation name is unknown', () => {
    const animations = { get: vi.fn(() => null) };
    const engine = { playAnimation: vi.fn() };
    registry.playAnimation.onPress({ setLed: vi.fn(), engine, animations, params: { animation: 'Nope', color: GREEN }, state: {} });
    expect(engine.playAnimation).not.toHaveBeenCalled();
  });
});
