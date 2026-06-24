module.exports = {
  idleColor: (params) => params.off,
  onPress: (ctx) => {
    ctx.state.on = !ctx.state.on;
    ctx.setLed(ctx.state.on ? ctx.params.on : ctx.params.off);
  },
  onRelease: () => {},
};
