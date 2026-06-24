module.exports = {
  idleColor: (params) => params.idle,
  onPress: (ctx) => ctx.setLed(ctx.params.active),
  onRelease: (ctx) => ctx.setLed(ctx.params.idle),
};
