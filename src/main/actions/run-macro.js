// src/main/actions/run-macro.js
// Written as an ES module so that vite-node (Vitest) processes it through
// the ESM module runner where vi.mock('sleep.js') intercepts the import.
// index.js imports this file with ESM `import` for the same reason.
// NOTE: main.js must use `await import('./actions')` (Task 6) rather than
// `require('./actions')` because index.js is now ESM.
import sleep from '../sleep.js';

export default {
  idleColor: (params) => params.color,
  onPress: async (ctx) => {
    if (ctx.state.running) return;
    ctx.state.running = true;
    try {
      ctx.setLed(ctx.params.activeColor);
      for (const step of ctx.params.steps) {
        if (step.kind === 'key') await ctx.executor.tapKey(step.value);
        else if (step.kind === 'text') await ctx.executor.typeText(step.value);
        else if (step.kind === 'delay') await sleep(Math.max(0, Number(step.value) || 0));
        else console.warn(`[runMacro] unknown step kind: ${step.kind}`);
      }
    } catch (_err) {
      // step error — swallow; finally resets state and LED regardless
    } finally {
      ctx.state.running = false;
      ctx.setLed(ctx.params.color);
    }
  },
  onRelease: () => {},
};
