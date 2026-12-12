// Time Tracker: named stopwatches, one running at a time. Kept in the shared AppHub store.
//
// A tracker is { id, name, elapsed, startTime }: elapsed is banked milliseconds, startTime is
// the epoch ms it last started (null when paused). Running time survives reloads and closed tabs.

import * as store from '../_shared/store.js';
import { menu } from '../_shared/menu.js';
import { startReorder, reordering, inOrder } from '../_shared/reorder.js';

const APP = 'time-tracker';
store.markUsed(APP);
const KEY = 'trackers';

const list = document.getElementById('trackers');
const empty = document.getElementById('empty');
const total = document.getElementById('total');
const totalTime = document.getElementById('total-time');
const statusEl = document.getElementById('status');
const baseTitle = document.title;

let trackers = [];
let statusTimer;

// ---------- storage ----------

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function normalize(t) {
  const n = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);
  return {
    id: typeof t.id === 'string' || typeof t.id === 'number' ? String(t.id) : uid(),
    name: typeof t.name === 'string' && t.name.trim() ? t.name.trim() : 'Untitled',
    elapsed: n(t.elapsed) ?? 0,
    startTime: n(t.startTime),
  };
}

async function load() {
  try {
    const data = await store.get(APP, KEY);
    const list = Array.isArray(data) ? data.filter((t) => t && typeof t === 'object').map(normalize) : [];
    // Only one may run; if bad data says several, keep the most recently started.
    const running = list.filter((t) => t.startTime !== null).sort((a, b) => b.startTime - a.startTime);
    for (const t of running.slice(1)) pause(t);
    return list;
  } catch (e) {
    status('Could not read saved trackers: ' + e.message);
    return [];
  }
}

function save() {
  return store.set(APP, KEY, trackers).catch((e) => status('Could not save: ' + e.message));
}

store.subscribe(APP, async () => {
  if (reordering() || list.querySelector('input')) return; // don't yank a name being typed or a drag; next save wins
  trackers = await load();
  render();
});

// ---------- time ----------

function total_ms(t, now = Date.now()) {
  return t.elapsed + (t.startTime !== null ? Math.max(0, now - t.startTime) : 0);
}

function fmt(ms) {
  const s = Math.floor(ms / 1000);
  const pad = (v) => String(v).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

function pause(t) {
  if (t.startTime === null) return;
  t.elapsed = total_ms(t);
  t.startTime = null;
}

function toggle(t) {
  const now = Date.now();
  if (t.startTime !== null) {
    pause(t);
  } else {
    for (const o of trackers) pause(o);
    t.startTime = now;
  }
  save();
  render();
}

// Update only the clock text once a second.
function tick() {
  const now = Date.now();
  let sum = 0;
  let running = null;
  for (const t of trackers) {
    const ms = total_ms(t, now);
    sum += ms;
    if (t.startTime !== null) running = t;
    const el = list.querySelector(`[data-id="${CSS.escape(t.id)}"] .time`);
    if (el) el.textContent = fmt(ms);
  }
  totalTime.textContent = fmt(sum);
  document.title = running ? `▶ ${fmt(total_ms(running, now))} ${running.name} · Time Tracker` : baseTitle;
}

// ---------- rendering ----------

function status(msg) {
  statusEl.textContent = msg;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => (statusEl.textContent = ''), 4000);
}

function render() {
  list.replaceChildren(...trackers.map(row));
  empty.hidden = trackers.length > 0;
  total.hidden = trackers.length === 0;
  tick();
}

function iconButton(cls, label, text, onClick) {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'icon ' + cls, textContent: text, title: label });
  b.setAttribute('aria-label', label);
  b.addEventListener('click', onClick);
  return b;
}

function row(t) {
  const li = document.createElement('li');
  li.className = 'tracker' + (t.startTime !== null ? ' running' : '');
  li.dataset.id = t.id;

  const btn = Object.assign(document.createElement('button'), { type: 'button', className: 'toggle' });
  btn.setAttribute('aria-pressed', String(t.startTime !== null));
  btn.title = t.startTime !== null ? 'Pause' : 'Start';
  const state = Object.assign(document.createElement('span'), { className: 'state', textContent: t.startTime !== null ? '❚❚' : '▶' });
  state.setAttribute('aria-hidden', 'true');
  const time = Object.assign(document.createElement('span'), { className: 'time', textContent: fmt(total_ms(t)) });
  const name = Object.assign(document.createElement('span'), { className: 'name', textContent: t.name });
  btn.append(state, time, name);
  btn.addEventListener('click', () => toggle(t));

  li.append(
    btn,
    iconButton('edit', `Rename ${t.name}`, '✎', () => editName(li, t)),
    iconButton('del', `Remove ${t.name}`, '✕', () => remove(t)),
  );
  return li;
}

// Replace a row's contents with a name input. Enter saves, Escape (or empty) cancels.
// `isNew` removes the tracker again if it is cancelled.
function editName(li, t, isNew = false) {
  const input = Object.assign(document.createElement('input'), { type: 'text', value: isNew ? '' : t.name, placeholder: 'Tracker name', maxLength: 100 });
  input.setAttribute('aria-label', 'Tracker name');
  li.replaceChildren(input);
  input.focus();
  input.select();

  let done = false;
  const finish = (commit) => {
    if (done) return;
    done = true;
    const v = input.value.trim();
    if (commit && v) {
      t.name = v;
      if (isNew) trackers.push(t);
      save();
    }
    render();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
}

function remove(t) {
  if (!confirm(`Remove the tracker "${t.name}"?`)) return;
  trackers = trackers.filter((o) => o !== t);
  save();
  render();
}

// ---------- toolbar ----------

document.getElementById('add').addEventListener('click', () => {
  if (list.querySelector('input')) return list.querySelector('input').focus();
  const t = normalize({ id: uid(), name: 'x', elapsed: 0, startTime: null });
  const li = document.createElement('li');
  li.className = 'tracker';
  list.append(li);
  empty.hidden = true;
  editName(li, t, true);
});

document.getElementById('reset').addEventListener('click', () => {
  if (!trackers.length || !confirm('Reset every tracker to zero? Names are kept.')) return;
  for (const t of trackers) {
    t.elapsed = 0;
    t.startTime = null;
  }
  save();
  render();
});

function removeAll() {
  if (!trackers.length || !confirm(`Remove all ${trackers.length} trackers?`)) return;
  trackers = [];
  save();
  render();
}

function reorder() {
  startReorder(list, {
    onDone(ids) {
      trackers = inOrder(trackers, ids);
      save();
      render();
    },
    onCancel: render,
  });
}

menu([
  { label: 'Reorder', enabled: () => trackers.length > 1 && !list.querySelector('input'), run: reorder },
  { label: 'Remove all', danger: true, enabled: () => trackers.length > 0, run: removeAll },
]);

// First visit (nothing saved yet, not even an empty list): start with three sample trackers
// so the page shows how it works. Deleting them all leaves it empty for good.
const firstVisit = (await store.get(APP, KEY).catch(() => null)) === undefined;
if (firstVisit) {
  trackers = ['Project work', 'Email', 'Meetings'].map((name) => ({ id: uid(), name, elapsed: 0, startTime: null }));
  save();
} else {
  trackers = await load();
}
render();
setInterval(tick, 1000);

// Test hook: lets an automated check reach the app's state without touching it otherwise.
window.__timeTracker = { get trackers() { return trackers; }, APP, KEY, ready: true };
