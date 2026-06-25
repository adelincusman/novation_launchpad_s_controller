const fs = require('fs');

const EVENTS = {
  UserPromptSubmit: 'working',
  PreToolUse: 'working',
  PermissionRequest: 'waiting',
  Stop: 'done',
};

class ClaudeHooksInstaller {
  constructor(settingsPath, writerPath) {
    this.settingsPath = settingsPath;
    this.writerPath = writerPath;
  }

  _managedEntry(word) {
    return {
      _launchpadManaged: true,
      hooks: [{ type: 'command', command: `node "${this.writerPath}" ${word}` }],
    };
  }

  ensure() {
    let settings = {};
    try {
      settings = JSON.parse(fs.readFileSync(this.settingsPath, 'utf8'));
    } catch (e) { settings = {}; } // missing or invalid -> start fresh
    if (!settings.hooks || typeof settings.hooks !== 'object') settings.hooks = {};
    for (const [event, word] of Object.entries(EVENTS)) {
      const existing = Array.isArray(settings.hooks[event]) ? settings.hooks[event] : [];
      const kept = existing.filter((e) => !e || !e._launchpadManaged); // drop our old managed entries
      settings.hooks[event] = [...kept, this._managedEntry(word)];
    }
    try {
      fs.writeFileSync(this.settingsPath, JSON.stringify(settings, null, 2));
      return true;
    } catch (e) {
      console.warn(`[ClaudeHooksInstaller] could not write ${this.settingsPath}: ${e.message}`);
      return false;
    }
  }
}

module.exports = ClaudeHooksInstaller;
