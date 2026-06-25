module.exports = {
  idleColor: (params) => params.color,
  onPress: (ctx) => {
    ctx.executor.typeText(ctx.params.text);
    ctx.setLed(ctx.params.color);
  },
  onRelease: () => {},
};
