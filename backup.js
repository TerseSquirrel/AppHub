// AppHub backup page: export and import every app's data, per app.

import * as store from './apps/_shared/store.js';
import { APPS } from './apps/_shared/registry.js';

const $ = (id) => document.getElementById(id);
const nameOf = (id) => (id === 'hub' ? 'AppHub (app order and recently used)' : APPS.find((a) => a.id === id)?.name ?? id);
let statusTimer;
let pending = null; // parsed backup waiting for confirmation

function status(msg) {
  $('status').textContent = msg;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => ($('status').textContent = ''), 5000);
}

function fmtBytes(n) {
  if (n == null) return '?';
  if (n < 1024) return n + ' B';
  if (n < 1024 ** 2) return (n / 1024).toFixed(1) + ' KB';
  if (n < 1024 ** 3) return (n / 1024 ** 2).toFixed(1) + ' MB';
  return (n / 1024 ** 3).toFixed(1) + ' GB';
}

function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

// ---------- usage table ----------

async function refresh() {
  let sum = {};
  try {
    sum = await store.summary();
  } catch (e) {
    status('Could not read app data: ' + e.message);
  }
  const ids = [...new Set([...APPS.map((a) => a.id), ...Object.keys(sum)])].sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const tbody = $('usage');
  tbody.replaceChildren();
  for (const id of ids) {
    const s = sum[id];
    const box = el('input', { type: 'checkbox', checked: !!s, disabled: !s, value: id });
    box.setAttribute('aria-label', 'Include ' + nameOf(id));
    box.addEventListener('change', syncAll);
    tbody.append(
      el('tr', {},
        el('td', {}, box),
        el('td', { textContent: nameOf(id) }),
        el('td', { className: 'num', textContent: s ? fmtBytes(s.bytes) : '—' }),
        el('td', { textContent: s?.updated ? new Date(s.updated).toLocaleString() : '—' }),
      ),
    );
  }
  syncAll();

  const info = await store.storageInfo();
  $('storage-info').textContent =
    `Browser storage for this site: ${fmtBytes(info.usage)} used of ${fmtBytes(info.quota)} available. ` +
    (info.persisted ? 'Kept permanently (the browser will not clear it to save space).' : 'Not yet marked permanent: the browser may clear it if the disk gets full.');
  $('persist').hidden = info.persisted;
}

function boxes() {
  return [...$('usage').querySelectorAll('input[type=checkbox]:not(:disabled)')];
}

function syncAll() {
  const b = boxes();
  $('all').checked = b.length > 0 && b.every((x) => x.checked);
  $('all').indeterminate = b.some((x) => x.checked) && !b.every((x) => x.checked);
  $('export').disabled = !b.some((x) => x.checked);
}

$('all').addEventListener('change', () => {
  for (const b of boxes()) b.checked = $('all').checked;
  syncAll();
});

$('persist').addEventListener('click', async () => {
  const ok = await store.requestPersist();
  status(ok ? 'Storage marked permanent.' : 'The browser declined. Exporting regularly is your backup.');
  refresh();
});

// ---------- export ----------

// apphub-backup-YYYY-MM-DD-HHMMSS.json in local time, so two backups a minute apart get different
// names and an evening backup carries today's date (toISOString() is UTC).
export function backupName(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  return `apphub-backup-${date}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.json`;
}

$('export').addEventListener('click', async () => {
  const apps = boxes().filter((b) => b.checked).map((b) => b.value);
  const backup = await store.exportApps(apps);
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
  const a = el('a', { href: url, download: backupName() });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status(`Exported ${apps.map(nameOf).join(', ')}.`);
});

// ---------- import ----------

$('import').addEventListener('click', () => $('import-file').click());

$('import-file').addEventListener('change', async () => {
  const file = $('import-file').files[0];
  $('import-file').value = '';
  if (!file) return;
  let data;
  try {
    data = store.readBackup(JSON.parse(await file.text()));
  } catch (e) {
    status(e instanceof SyntaxError ? 'That file is not valid JSON.' : e.message);
    return;
  }
  const ids = Object.keys(data);
  if (!ids.length) {
    status('That backup has no app data in it.');
    return;
  }
  pending = data;
  $('import-name').textContent = file.name;
  $('import-apps').replaceChildren(
    ...ids.map((id) => {
      const box = el('input', { type: 'checkbox', checked: true, value: id });
      box.setAttribute('aria-label', 'Import ' + nameOf(id));
      return el('tr', {}, el('td', {}, box), el('td', { textContent: nameOf(id) }), el('td', { className: 'num', textContent: fmtBytes(new Blob([JSON.stringify(data[id])]).size) }));
    }),
  );
  $('import-panel').hidden = false;
  $('import-go').focus();
});

$('import-cancel').addEventListener('click', () => {
  pending = null;
  $('import-panel').hidden = true;
});

$('import-go').addEventListener('click', async () => {
  const apps = [...$('import-apps').querySelectorAll('input:checked')].map((b) => b.value);
  if (!pending || !apps.length) return;
  try {
    await store.importApps(pending, apps);
    status(`Imported ${apps.map(nameOf).join(', ')}.`);
  } catch (e) {
    status('Import failed, nothing was changed: ' + e.message);
  }
  pending = null;
  $('import-panel').hidden = true;
  refresh();
});

document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refresh());

refresh();
window.__backup = { refresh, ready: true };
