// Map an in-asar path to its app.asar.unpacked equivalent.
//
// Helper scripts launched by EXTERNAL processes (powershell.exe for the
// launch/focus helpers, node.exe for the state-writer hook) cannot read files
// packed inside app.asar — asar is a virtual filesystem only Electron
// understands. Those files are asarUnpack'd (see package.json build config) so
// they exist on disk under app.asar.unpacked; this rewrites the path that
// path.join(__dirname, ...) produces (which points into app.asar) to the real
// unpacked location. No-op in dev (no app.asar in the path).
module.exports = (p) => p.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
