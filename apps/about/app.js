// About: shows the AppHub version. Everything else on the page is static.

import * as store from '../_shared/store.js';
import { VERSION } from '../_shared/version.js';

store.markUsed('about');
document.getElementById('version').textContent = VERSION;

window.__about = { VERSION, ready: true };
