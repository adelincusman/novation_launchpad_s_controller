class AnimationPlayer {
  constructor(device, sleep) {
    this.device = device;
    this.sleep = sleep;
    this.stopped = false;
  }

  _paint(grid) {
    for (let i = 0; i < 64; i++) {
      this.device.setPad(i % 8, Math.floor(i / 8), grid[i]);
    }
  }

  async play(animation, onDone) {
    this.stopped = false;
    const frames = animation.frames || [];
    if (frames.length === 0) {
      // nothing to render; complete naturally without looping forever on loop:true
      if (onDone) onDone();
      return;
    }
    do {
      for (const frame of frames) {
        if (this.stopped) break;
        this._paint(frame.grid);
        await this.sleep(frame.durationMs);
        if (this.stopped) break;
      }
    } while (animation.loop && !this.stopped);
    if (!this.stopped && onDone) onDone();
  }

  stop() {
    this.stopped = true;
  }
}

module.exports = AnimationPlayer;
