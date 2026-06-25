module.exports = {
  idleColor: (params) => params.color,
  onPress: (ctx) => {
    ctx.launcher.open(ctx.params.target);
    ctx.setLed(ctx.params.color);
  },
  onRelease: () => {},
};
