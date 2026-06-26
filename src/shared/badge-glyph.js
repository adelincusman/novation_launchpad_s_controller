const GLYPHS = {
  staticColor: '■',
  toggle: '⇄',
  momentary: '↧',
  sendKey: 'K',
  switchProfile: 'P',
  launch: 'L',
  typeText: 'T',
  runMacro: 'M',
  playAnimation: 'A',
  claudeDevInstance: 'C',
};

module.exports = (type) => GLYPHS[type] || '●';
