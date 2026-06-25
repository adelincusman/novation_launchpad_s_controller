import { describe, it, expect } from 'vitest';
import instanceId from '../../src/main/claude/instance-id.js';

describe('instanceId', () => {
  it('sanitizes a grid pad key', () => { expect(instanceId('grid:2,3')).toBe('grid-2-3'); });
  it('sanitizes top/scene keys', () => {
    expect(instanceId('top:0')).toBe('top-0');
    expect(instanceId('scene:7')).toBe('scene-7');
  });
  it('only produces [A-Za-z0-9_-]', () => { expect(/^[\w-]+$/.test(instanceId('grid:2,3'))).toBe(true); });
});
