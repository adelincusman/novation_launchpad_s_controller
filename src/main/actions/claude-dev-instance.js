module.exports = {
  idleColor: () => ({ r: 0, g: 0 }),
  // Idempotent: the manager focuses an existing window or launches claude.
  onPress: (ctx) => ctx.instances.open(ctx.padKey, ctx.params),
  onRelease: () => {},
};
