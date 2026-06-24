// Smoke test fara Electron: aprinde toata grila verde, apoi citeste apasarile.
// Rulare: node scripts/smoke-test.js  (cu Launchpad S conectat)
const MidiService = require('../src/main/midi-service');
const LaunchpadDevice = require('../src/main/launchpad-device');
const { GREEN, OFF } = require('../src/shared/colors');

const midi = new MidiService();
if (!midi.connect()) {
  console.error('Launchpad S negasit. Verifica conexiunea USB.');
  process.exit(1);
}
console.log('Conectat la', midi.portName);
const dev = new LaunchpadDevice(midi);

dev.reset();
for (let y = 0; y < 8; y++) {
  for (let x = 0; x < 8; x++) dev.setPad(x, y, GREEN);
}
console.log('Toata grila ar trebui sa fie verde. Apasa pad-uri (Ctrl+C pentru iesire).');

dev.on('press', (p) => console.log('PRESS', p));
dev.on('release', (p) => console.log('RELEASE', p));

process.on('SIGINT', () => {
  dev.reset();
  midi.disconnect();
  console.log('\nGata.');
  process.exit(0);
});
