// src/main/mapping-engine.js
const { eventToKey, parseKey } = require('../shared/pad-key');
const sleep = require('./sleep');
const AnimationPlayer = require('./animation-player');
const instanceId = require('./claude/instance-id');
const stateColor = require('./claude/state-color');

class MappingEngine {
  constructor(device, registry, profiles, executor, launcher, animations, injectedSleep = sleep, instances = null, monitor = null) {
    this.device = device;
    this.registry = registry;
    this.profiles = profiles;
    this.executor = executor;
    this.launcher = launcher;
    this.animations = animations;
    this.sleep = injectedSleep;
    this.instances = instances;
    this.monitor = monitor;
    this.instancePads = new Map();
    this.state = new Map(); // padKey -> per-pad state object
    this.activeProfile = null; // cached; refreshed by applyProfile()
    this.animation = null; // active AnimationPlayer or null
    device.on('press', (ev) => this._handle(ev, 'onPress'));
    device.on('release', (ev) => this._handle(ev, 'onRelease'));
    if (monitor) monitor.on('change', (e) => this.setInstanceState(e.id, e.state));
  }

  _setLed(key, color) {
    const t = parseKey(key);
    if (t.type === 'grid') this.device.setPad(t.x, t.y, color);
    else if (t.type === 'top') this.device.setTop(t.i, color);
    else if (t.type === 'scene') this.device.setScene(t.i, color);
  }

  _ctx(key, binding) {
    if (!this.state.has(key)) this.state.set(key, {});
    return {
      setLed: (color) => this._setLed(key, color),
      params: binding.params,
      state: this.state.get(key),
      executor: this.executor,
      profiles: this.profiles,
      engine: this,
      launcher: this.launcher,
      animations: this.animations,
      sleep: this.sleep,
      instances: this.instances,
      padKey: key,
      instanceId: instanceId(key),
    };
  }

  applyProfile() {
    if (this.animation) { this.animation.stop(); this.animation = null; }
    this.device.reset();
    this.state.clear();
    this.activeProfile = this.profiles.getActive(); // cache once
    const profile = this.activeProfile;
    for (const [key, binding] of Object.entries(profile.bindings)) {
      const handler = this.registry[binding.type];
      if (!handler) {
        console.warn(`[MappingEngine] unknown action type: ${binding.type}`);
        continue;
      }
      this._setLed(key, handler.idleColor(binding.params));
    }
    this.instancePads = new Map();
    for (const [key, binding] of Object.entries(profile.bindings)) {
      if (binding.type !== 'claudeDevInstance') continue;
      const id = instanceId(key);
      this.instancePads.set(id, key);
      const running = this.instances && this.instances.isRunning(id);
      const word = running && this.monitor ? this.monitor.readNow(id) : 'off';
      this._setLed(key, stateColor(word));
    }
  }

  setInstanceState(id, state) {
    const key = this.instancePads.get(id);
    if (key) this._setLed(key, stateColor(state));
  }

  _handle(ev, method) {
    if (this.animation) {
      // any press/release while animating stops it and returns to the profile
      this.stopAnimation();
      return;
    }
    const key = eventToKey(ev);
    // Use cached profile; fall back to a one-time fetch if not yet cached
    if (!this.activeProfile) this.activeProfile = this.profiles.getActive();
    const profile = this.activeProfile;
    const binding = profile.bindings[key];
    if (!binding) return;
    const handler = this.registry[binding.type];
    if (!handler || typeof handler[method] !== 'function') return;
    handler[method](this._ctx(key, binding));
  }

  activate(name) {
    this.profiles.setActive(name);
    this.applyProfile();
  }

  cycle(direction) {
    this.profiles.cycle(direction);
    this.applyProfile();
  }

  playAnimation(animation) {
    if (!animation || !animation.frames || animation.frames.length === 0) {
      console.warn('[MappingEngine] playAnimation: empty or missing animation');
      return;
    }
    if (this.animation) this.animation.stop();
    this.device.reset();
    this.animation = new AnimationPlayer(this.device, this.sleep);
    this.animation.play(animation, () => this._onAnimationDone())
      .catch((e) => {
        console.warn(`[MappingEngine] animation failed: ${e && e.message}`);
        if (this.animation) { this.animation = null; this.applyProfile(); }
      });
  }

  _onAnimationDone() {
    this.animation = null;
    this.applyProfile();
  }

  stopAnimation() {
    if (!this.animation) return;
    this.animation.stop();
    this.animation = null;
    this.applyProfile();
  }
}

module.exports = MappingEngine;
