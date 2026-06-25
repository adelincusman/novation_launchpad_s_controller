// src/main/actions/index.js
// Converted to ESM so that run-macro.js (ESM, needed for vi.mock sleep interception)
// can be imported via `import` and stay in vite-node's module runner.
// CJS action files (static-color, toggle, etc.) are imported via default-export interop.
// NOTE: main.js must use `await import('./actions')` in Task 6.
import staticColor from './static-color.js';
import toggle from './toggle.js';
import momentary from './momentary.js';
import sendKey from './send-key.js';
import switchProfile from './switch-profile.js';
import launch from './launch.js';
import typeText from './type-text.js';
import runMacro from './run-macro.js';

export default { staticColor, toggle, momentary, sendKey, switchProfile, launch, typeText, runMacro };
