module.exports = {
  idleColor: (params) => params.color,
  onPress: (ctx) => ctx.engine.cycle(ctx.params.direction),
  onRelease: () => {},
};
