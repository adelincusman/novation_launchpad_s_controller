// src/main/action-executor.js
const MODIFIERS = { Ctrl: 'LeftControl', Shift: 'LeftShift', Alt: 'LeftAlt', Meta: 'LeftSuper' };

class ActionExecutor {
  constructor(keyboard) {
    this.keyboard = keyboard; // nut.js `keyboard` with a `Key` map
  }

  _resolve(token) {
    const Key = this.keyboard.Key;
    if (MODIFIERS[token] && Key[MODIFIERS[token]] !== undefined) return Key[MODIFIERS[token]];
    if (Key[token] !== undefined) return Key[token];
    return undefined;
  }

  async tapKey(spec) {
    try {
      const tokens = spec.split('+').map((t) => t.trim());
      const keys = tokens.map((t) => this._resolve(t));
      if (keys.some((k) => k === undefined)) {
        console.warn(`[ActionExecutor] unknown key spec: ${spec}`);
        return;
      }
      await this.keyboard.type(...keys);
    } catch (e) {
      console.warn(`[ActionExecutor] tapKey failed for ${spec}: ${e && e.message}`);
    }
  }

  async typeText(text) {
    try {
      await this.keyboard.type(text);
    } catch (e) {
      console.warn(`[ActionExecutor] typeText failed: ${e && e.message}`);
    }
  }
}

module.exports = ActionExecutor;
