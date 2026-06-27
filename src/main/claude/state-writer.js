const path = require('path');

function writeState(env, word, fs, event) {
  const id = env.CLAUDE_DEV_INSTANCE_ID;
  const dir = env.CLAUDE_DEV_STATE_DIR;
  if (!id || !dir) return null;
  const safeId = String(id).replace(/[^A-Za-z0-9_-]/g, '-');
  const w = String(word || '').trim();
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${safeId}.state`);
  fs.writeFileSync(file, w);
  // Trace which hook fired and when, to diagnose the state pipeline later.
  // Never let logging break the hook.
  try {
    const line = `${new Date().toISOString()} [${safeId}] ${event || '?'} -> ${w}\n`;
    fs.appendFileSync(path.join(dir, 'state.log'), line);
  } catch (e) { /* ignore */ }
  return file;
}

// When invoked as a hook command: `node state-writer.js <word> <event>`
if (require.main === module) {
  try { writeState(process.env, process.argv[2], require('fs'), process.argv[3]); } catch (e) { /* never break the hook */ }
}

module.exports = { writeState };
