module.exports = {
  idleColor: (params) => params.color,
  onPress: async (ctx) => {
    if (ctx.state.running) return;
    ctx.state.running = true;
    try {
      ctx.setLed(ctx.params.activeColor);
      for (const step of ctx.params.steps ?? []) {
        if (step.kind === 'key') await ctx.executor.tapKey(step.value);
        else if (step.kind === 'text') await ctx.executor.typeText(step.value);
        else if (step.kind === 'delay') await ctx.sleep(Math.max(0, Number(step.value) || 0));
        else console.warn(`[runMacro] unknown step kind: ${step.kind}`);
      }
    } catch (err) {
      // a step rejected — abort the macro; the finally resets state and LED
      console.warn(`[runMacro] step rejected, aborting macro: ${err && err.message}`);
    // Note: if the active profile changes while this macro is running, the finally
    // still repaints THIS pad's idle color against possibly-stale state. This is an
    // accepted fire-and-forget edge that self-corrects on the next applyProfile.
    } finally {
      ctx.state.running = false;
      ctx.setLed(ctx.params.color);
    }
  },
  onRelease: () => {},
};
