import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import InstanceStateMonitor from '../../src/main/claude/state-monitor.js';

let dir, mon;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-mon-')); });
afterEach(() => { if (mon) mon.stop(); fs.rmSync(dir, { recursive: true, force: true }); });

const once = (em, ev) => new Promise((res) => em.once(ev, res));

describe('InstanceStateMonitor', () => {
  it('emits change when a .state file is written', async () => {
    mon = new InstanceStateMonitor(dir);
    mon.start();
    const p = once(mon, 'change');
    fs.writeFileSync(path.join(dir, 'grid-0-0.state'), 'working');
    const e = await p;
    expect(e).toEqual({ id: 'grid-0-0', state: 'working' });
  });

  it('readNow returns off for an absent instance', () => {
    mon = new InstanceStateMonitor(dir);
    mon.start();
    expect(mon.readNow('nope')).toBe('off');
  });

  it('readNow returns the current word', () => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'x.state'), 'done');
    mon = new InstanceStateMonitor(dir);
    mon.start();
    expect(mon.readNow('x')).toBe('done');
  });
});
