// AppHub shared storage: one IndexedDB database for every app on the origin.
//
// Records live in one object store keyed by [app, key]. Values must be JSON-safe
// (plain objects, arrays, strings, numbers, booleans, null) so suite backups round-trip.
// Other tabs hear about changes through a BroadcastChannel.

const DB_NAME = 'apphub';
const DB_VERSION = 1;
const STORE = 'kv';
const SUITE = 'apphub';
const BACKUP_VERSION = 1;

const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('apphub') : null;
let dbPromise = null;
let persistAsked = false;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: ['app', 'key'] });
    };
    req.onsuccess = () => {
      const db = req.result;
      // A newer version of the hub opened elsewhere: let it upgrade, reopen on next use.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
    req.onblocked = () => reject(new Error('AppHub storage is blocked by another open tab. Close other AppHub tabs and retry.'));
  });
  return dbPromise;
}

// Run `fn(store)` in one transaction; resolves with whatever fn stored in `result.value`
// once the transaction has committed.
async function run(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const result = { value: undefined };
    tx.oncomplete = () => resolve(result.value);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
    fn(tx.objectStore(STORE), result);
  });
}

function appRange(app) {
  // [app] sorts before [app, anyKey], and [app, []] sorts after every [app, string].
  return IDBKeyRange.bound([app], [app, []]);
}

function checkApp(app) {
  if (typeof app !== 'string' || !app) throw new TypeError('app id must be a non-empty string');
}

function notify(msg) {
  if (channel) channel.postMessage(msg);
}

function askPersist() {
  if (persistAsked) return;
  persistAsked = true;
  navigator.storage?.persist?.().catch(() => {});
}

// ---------- per-app API ----------

export async function get(app, key) {
  checkApp(app);
  return run('readonly', (s, r) => {
    s.get([app, key]).onsuccess = (e) => (r.value = e.target.result?.value);
  });
}

export async function set(app, key, value) {
  checkApp(app);
  askPersist();
  await run('readwrite', (s) => s.put({ app, key, value, updated: Date.now() }));
  notify({ type: 'change', app, key });
}

export async function del(app, key) {
  checkApp(app);
  await run('readwrite', (s) => s.delete([app, key]));
  notify({ type: 'change', app, key });
}

// All of one app's records: [{ key, value, updated }].
export async function list(app) {
  checkApp(app);
  return run('readonly', (s, r) => {
    s.getAll(appRange(app)).onsuccess = (e) =>
      (r.value = e.target.result.map(({ key, value, updated }) => ({ key, value, updated })));
  });
}

// Call `cb({ type, app, key })` when another tab changes this app's data.
// type is 'change' (one key) or 'replaced' (the whole app, e.g. after an import).
// Returns an unsubscribe function.
export function subscribe(app, cb) {
  if (!channel) return () => {};
  const onMsg = (e) => {
    if (e.data && e.data.app === app) cb(e.data);
  };
  channel.addEventListener('message', onMsg);
  return () => channel.removeEventListener('message', onMsg);
}

// ---------- recently used (the hub sorts by this) ----------

// Each app calls markUsed(APP) once when it opens. Stored as hub/recent = { [app]: epoch ms }.
export async function markUsed(app) {
  checkApp(app);
  try {
    const recent = (await get('hub', 'recent')) || {};
    recent[app] = Date.now();
    await set('hub', 'recent', recent);
  } catch {
    // Ordering is a nicety; never let it break an app.
  }
}

export async function recent() {
  const r = await get('hub', 'recent');
  return r && typeof r === 'object' ? r : {};
}

// ---------- suite API (used by the hub) ----------

// { [app]: { keys, bytes, updated } } for every app with data.
export async function summary() {
  const all = await run('readonly', (s, r) => {
    s.getAll().onsuccess = (e) => (r.value = e.target.result);
  });
  const out = {};
  for (const rec of all) {
    const a = (out[rec.app] ??= { keys: 0, bytes: 0, updated: 0 });
    a.keys += 1;
    a.bytes += new Blob([JSON.stringify(rec.value) ?? '']).size;
    a.updated = Math.max(a.updated, rec.updated || 0);
  }
  return out;
}

// Backup object for the given apps (all apps when omitted).
export async function exportApps(apps) {
  const all = await run('readonly', (s, r) => {
    s.getAll().onsuccess = (e) => (r.value = e.target.result);
  });
  const data = {};
  for (const rec of all) {
    if (apps && !apps.includes(rec.app)) continue;
    (data[rec.app] ??= {})[rec.key] = rec.value;
  }
  return { suite: SUITE, version: BACKUP_VERSION, exported: new Date().toISOString(), data };
}

// Validate a parsed backup file; returns its `data` or throws with a readable message.
export function readBackup(obj) {
  if (!obj || obj.suite !== SUITE || typeof obj.data !== 'object' || obj.data === null || Array.isArray(obj.data)) {
    throw new Error('That file is not an AppHub backup.');
  }
  if (obj.version > BACKUP_VERSION) throw new Error('That backup is from a newer AppHub. Reload the page and retry.');
  for (const [app, keys] of Object.entries(obj.data)) {
    if (!app || typeof keys !== 'object' || keys === null || Array.isArray(keys)) {
      throw new Error(`Backup entry "${app}" is malformed.`);
    }
  }
  return obj.data;
}

// Replace the selected apps' data with the backup's, in one transaction.
// Apps not selected are left untouched.
export async function importApps(data, apps) {
  const now = Date.now();
  await run('readwrite', (s) => {
    for (const app of apps) {
      const keys = data[app];
      if (!keys) continue;
      s.delete(appRange(app));
      for (const [key, value] of Object.entries(keys)) s.put({ app, key, value, updated: now });
    }
  });
  askPersist();
  for (const app of apps) notify({ type: 'replaced', app });
}

export async function storageInfo() {
  const est = (await navigator.storage?.estimate?.()) || {};
  const persisted = (await navigator.storage?.persisted?.()) ?? false;
  return { usage: est.usage ?? null, quota: est.quota ?? null, persisted };
}

export async function requestPersist() {
  return (await navigator.storage?.persist?.()) ?? false;
}
