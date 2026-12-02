// Entry point. The popover page's script is still one legacy file; it is split into modules later and imported here.
import { init } from './legacy.js';

// init() renders before it fetches, and render() and the snapshot-restore path
// touch bindings declared all over legacy.js. Importing it finishes evaluating
// that file first, so every one of them exists here; this replaces the rule
// that the call had to be legacy.js's last statement.
init();
