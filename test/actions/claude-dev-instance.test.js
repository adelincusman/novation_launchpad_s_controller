import { describe, it, expect, vi } from 'vitest';
import registry from '../../src/main/actions/index.js';

describe('claudeDevInstance', () => {
  it('idleColor is off', () => {
    expect(registry.claudeDevInstance.idleColor({})).toEqual({ r: 0, g: 0 });
  });
  it('launches when not running', () => {
    const instances = { isRunning: vi.fn(() => false), launch: vi.fn(), focus: vi.fn() };
    const params = { dir: 'D:\\p', args: '', label: 'x', terminalCmd: '' };
    registry.claudeDevInstance.onPress({ params, instances, instanceId: 'grid-0-0', padKey: 'grid:0,0' });
    expect(instances.launch).toHaveBeenCalledWith('grid:0,0', params);
    expect(instances.focus).not.toHaveBeenCalled();
  });
  it('focuses when already running', () => {
    const instances = { isRunning: vi.fn(() => true), launch: vi.fn(), focus: vi.fn() };
    registry.claudeDevInstance.onPress({ params: {}, instances, instanceId: 'grid-0-0', padKey: 'grid:0,0' });
    expect(instances.focus).toHaveBeenCalledWith('grid-0-0');
    expect(instances.launch).not.toHaveBeenCalled();
  });
});
