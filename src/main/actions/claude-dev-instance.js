module.exports = {
  idleColor: () => ({ r: 0, g: 0 }),
  onPress: (ctx) => {
    if (!ctx.instances.isRunning(ctx.instanceId)) ctx.instances.launch(ctx.padKey, ctx.params);
    else ctx.instances.focus(ctx.instanceId);
  },
  onRelease: () => {},
};
