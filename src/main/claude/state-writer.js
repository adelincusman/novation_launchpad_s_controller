const path = require('path');

function writeState(env, word, fs) {
  const id = env.CLAUDE_DEV_INSTANCE_ID;
  const dir = env.CLAUDE_DEV_STATE_DIR;
  if (!id || !dir) return null;
  const safeId = String(id).replace(/[^A-Za-z0-9_-]/g, '-');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${safeId}.state`);
  fs.writeFileSync(file, String(word || '').trim());
  return file;
}

// When invoked as a hook command: `node state-writer.js <word>`
if (require.main === module) {
  try { writeState(process.env, process.argv[2], require('fs')); } catch (e) { /* never break the hook */ }
}

module.exports = { writeState };
