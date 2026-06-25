module.exports = {
  idleColor: (params) => params.color,
  onPress: (ctx) => {
    const animation = ctx.animations.get(ctx.params.animation);
    if (animation) ctx.engine.playAnimation(animation);
    else console.warn(`[playAnimation] unknown animation: ${ctx.params.animation}`);
    ctx.setLed(ctx.params.color);
  },
  onRelease: () => {},
};
