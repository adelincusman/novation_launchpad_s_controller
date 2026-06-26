import { describe, it, expect, vi } from 'vitest';
import registry from '../../src/main/actions/index.js';

describe('claudeDevInstance', () => {
  it('idleColor is off', () => {
    expect(registry.claudeDevInstance.idleColor({})).toEqual({ r: 0, g: 0 });
  });

  it('opens (focus-or-launch) the instance on press', () => {
    const instances = { open: vi.fn() };
    const params = { dir: 'D:\\p', args: '', label: 'x', terminalCmd: '' };
    registry.claudeDevInstance.onPress({ params, instances, instanceId: 'grid-0-0', padKey: 'grid:0,0' });
    expect(instances.open).toHaveBeenCalledWith('grid:0,0', params);
  });
});
