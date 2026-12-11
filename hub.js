// AppHub page: one card per app, built from the registry.

import { APPS } from './apps/_shared/registry.js';

const list = document.getElementById('apps');
for (const a of APPS) {
  const link = Object.assign(document.createElement('a'), { className: 'card', href: a.path });
  link.append(
    Object.assign(document.createElement('strong'), { textContent: a.name }),
    Object.assign(document.createElement('span'), { textContent: a.blurb }),
  );
  const li = document.createElement('li');
  li.append(link);
  list.append(li);
}

window.__hub = { ready: true };
