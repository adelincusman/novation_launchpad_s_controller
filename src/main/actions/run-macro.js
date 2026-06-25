module.exports = {
  idleColor: (params) => params.color,
  onPress: async (ctx) => {
    if (ctx.state.running) return;
    ctx.state.running = true;
    try {
      ctx.setLed(ctx.params.activeColor);
      for (const step of ctx.params.steps) {
        if (step.kind === 'key') await ctx.executor.tapKey(step.value);
        else if (step.kind === 'text') await ctx.executor.typeText(step.value);
        else if (step.kind === 'delay') await ctx.sleep(Math.max(0, Number(step.value) || 0));
        else console.warn(`[runMacro] unknown step kind: ${step.kind}`);
      }
    } catch (_err) {
      // a step rejected — swallow; the finally resets state and LED regardless
    } finally {
      ctx.state.running = false;
      ctx.setLed(ctx.params.color);
    }
  },
  onRelease: () => {},
};
