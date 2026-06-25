const URL_SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]+:/; // 2+ chars before ':' → not a Windows drive letter

class SystemLauncher {
  constructor(shell) {
    this.shell = shell;
  }

  async open(target) {
    try {
      if (URL_SCHEME.test(target)) {
        await this.shell.openExternal(target);
      } else {
        const err = await this.shell.openPath(target);
        if (err) console.warn(`[SystemLauncher] openPath: ${err}`);
      }
    } catch (e) {
      console.warn(`[SystemLauncher] open failed for ${target}: ${e && e.message}`);
    }
  }
}

module.exports = SystemLauncher;
