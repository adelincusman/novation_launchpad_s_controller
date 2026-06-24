module.exports = {
  idleColor: (params) => params.color,
  onPress: (ctx) => {
    ctx.executor.tapKey(ctx.params.key);
    ctx.setLed(ctx.params.color);
  },
  onRelease: () => {},
};
