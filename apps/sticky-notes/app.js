// Sticky Notes: client-side only. State is an array of notes kept in the shared AppHub store.

import * as store from '../_shared/store.js';
import { menu } from '../_shared/menu.js';

const APP = 'sticky-notes';
store.markUsed(APP);
const KEY = 'notes';
const COLORS = ['#fff59d', '#ffccbc', '#c5e1a5', '#b3e5fc', '#e1bee7'];
const COLOR_NAMES = ['Yellow', 'Orange', 'Green', 'Blue', 'Purple'];
const SIZE = { w: 200, h: 200 };
const MIN = { w: 120, h: 100 }; // matches .note min-width / min-height in style.css

const board = document.getElementById('board');
const empty = document.getElementById('empty');
const statusEl = document.getElementById('status');

let notes = [];
let newColor = COLORS[0];
let saveTimer;
let statusTimer;

// ---------- storage ----------

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function num(v, fallback, min = 0) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.round(v)) : fallback;
}

function normalize(n, i) {
  return {
    id: typeof n.id === 'string' && n.id ? n.id : uid(),
    text: typeof n.text === 'string' ? n.text : '',
    color: COLORS.includes(n.color) ? n.color : COLORS[0],
    x: num(n.x, 24 + i * 24),
    y: num(n.y, 24 + i * 24),
    w: num(n.w, SIZE.w, MIN.w),
    h: num(n.h, SIZE.h, MIN.h),
    z: num(n.z, i + 1),
    updated: num(n.updated, Date.now()),
  };
}

function parseNotes(data) {
  const list = Array.isArray(data) ? data : data && Array.isArray(data.notes) ? data.notes : null;
  if (!list) return null;
  return list.filter((n) => n && typeof n === 'object').map(normalize);
}

async function load() {
  try {
    return parseNotes(await store.get(APP, KEY)) || [];
  } catch (e) {
    status('Could not read saved notes: ' + e.message);
    return [];
  }
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 300);
}

function flush() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  return store.set(APP, KEY, notes).catch((e) => status('Could not save: ' + e.message));
}

addEventListener('pagehide', () => saveTimer && flush());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && saveTimer) flush();
});

// Another tab (or a hub import) changed the notes: reload them, keeping the caret where it was.
store.subscribe(APP, async () => {
  const active = document.activeElement;
  const id = active && active.closest && active.closest('.note')?.dataset.id;
  const sel = id && active.tagName === 'TEXTAREA' ? [active.selectionStart, active.selectionEnd] : null;
  clearTimeout(saveTimer);
  saveTimer = undefined;
  notes = await load();
  render();
  if (id && sel) {
    const ta = board.querySelector(`.note[data-id="${CSS.escape(id)}"] textarea`);
    if (ta) {
      ta.focus();
      ta.setSelectionRange(sel[0], sel[1]);
    }
  }
});

// ---------- rendering ----------

function status(msg) {
  statusEl.textContent = msg;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => (statusEl.textContent = ''), 4000);
}

function topZ() {
  return notes.reduce((m, n) => Math.max(m, n.z), 0);
}

function place(el, n) {
  el.style.left = n.x + 'px';
  el.style.top = n.y + 'px';
  el.style.width = n.w + 'px';
  el.style.height = n.h + 'px';
  el.style.zIndex = n.z;
  el.style.background = n.color;
}

function updateEmpty() {
  empty.hidden = notes.length > 0;
}

function render() {
  board.querySelectorAll('.note').forEach((el) => el.remove());
  for (const n of notes) board.append(noteEl(n));
  updateEmpty();
}

function noteEl(n) {
  const el = document.createElement('article');
  el.className = 'note';
  el.dataset.id = n.id;
  el.innerHTML = `
    <div class="bar">
      <button class="color" type="button" title="Change color" aria-label="Change color">●</button>
      <button class="del" type="button" title="Delete note" aria-label="Delete note">×</button>
    </div>
    <textarea aria-label="Note text" placeholder="Write something…"></textarea>`;
  place(el, n);

  const ta = el.querySelector('textarea');
  ta.value = n.text;
  ta.addEventListener('input', () => {
    n.text = ta.value;
    n.updated = Date.now();
    save();
  });

  el.addEventListener('pointerdown', () => raise(n, el));
  el.addEventListener('focusin', () => raise(n, el));

  el.querySelector('.color').addEventListener('click', () => {
    n.color = COLORS[(COLORS.indexOf(n.color) + 1) % COLORS.length];
    place(el, n);
    save();
  });

  el.querySelector('.del').addEventListener('click', () => remove(n, el));

  makeDraggable(el.querySelector('.bar'), el, n);

  // The note itself is CSS-resizable; record its new size.
  new ResizeObserver(() => {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    // Skip the in-between sizes while tile/fit/cascade glide a note to its new size.
    if (!el.isConnected || board.classList.contains('arranging') || (w === n.w && h === n.h)) return;
    n.w = w;
    n.h = h;
    save();
  }).observe(el);

  return el;
}

function raise(n, el) {
  const z = topZ();
  if (n.z === z && notes.filter((o) => o.z === z).length === 1) return;
  n.z = z + 1;
  el.style.zIndex = n.z;
  save();
}

function makeDraggable(handle, el, n) {
  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    e.preventDefault();
    try {
      handle.setPointerCapture(e.pointerId);
    } catch {
      // Pointer already gone (e.g. released before this ran); the drag still works without capture.
    }
    const dx = e.clientX - n.x;
    const dy = e.clientY - n.y;

    const move = (ev) => {
      n.x = Math.max(0, Math.round(ev.clientX - dx));
      n.y = Math.max(0, Math.round(ev.clientY - dy));
      place(el, n);
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      n.updated = Date.now();
      save();
    };

    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  });
}

// ---------- arranging ----------

const GAP = 16;  // space between tiled notes and around the board edge
const STEP = 32; // how far each cascaded note sits down and right of the one before

// The right edge to wrap at. Leaves room for a vertical scrollbar, since a tall arrangement adds one
// (overlay scrollbars on phones measure 0).
function rightEdge(reserveBar = true) {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;width:100px;height:100px;overflow:scroll';
  document.body.append(probe);
  const bar = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  const shown = board.offsetWidth - board.clientWidth;
  return board.clientWidth - (shown || !reserveBar ? 0 : bar) - GAP;
}

// Moves notes to their new places (and sizes, for fit) with a short glide.
function arrange(positions) {
  board.classList.add('arranging');
  for (const [n, x, y] of positions) {
    n.x = x;
    n.y = y;
    n.updated = Date.now();
  }
  for (const el of board.querySelectorAll('.note')) {
    const n = notes.find((o) => o.id === el.dataset.id);
    if (n) place(el, n);
  }
  board.scrollTo(0, 0);
  setTimeout(() => board.classList.remove('arranging'), 300);
  save();
}

// Left to right in creation order, wrapping to a new row when the next note would pass the right edge.
function tile() {
  const right = rightEdge();
  const out = [];
  let x = GAP, y = GAP, rowH = 0;
  for (const n of notes) {
    if (x > GAP && x + n.w > right) {
      x = GAP;
      y += rowH + GAP;
      rowH = 0;
    }
    out.push([n, x, y]);
    x += n.w + GAP;
    rowH = Math.max(rowH, n.h);
  }
  arrange(out);
}

// A neat grid: every note gets the same size, scaled from the typical (median) note so a whole
// number of columns fills the board width. A phone that fits 1.8 notes across gets two slightly
// smaller ones per row; a wide screen gets slightly larger ones. Never below the note minimum.
function fit() {
  const median = (vals) => vals.sort((a, b) => a - b)[Math.floor(vals.length / 2)];
  const target = median(notes.map((n) => n.w));
  const targetH = median(notes.map((n) => n.h));
  const grid = (width) => {
    let cols = Math.max(1, Math.round((width + GAP) / (target + GAP)));
    const cell = (c) => Math.floor((width - (c - 1) * GAP) / c);
    while (cols > 1 && cell(cols) < MIN.w) cols--;
    const w = Math.max(MIN.w, cell(cols));
    const h = Math.max(MIN.h, Math.round((targetH * w) / target));
    const tall = GAP + Math.ceil(notes.length / cols) * (h + GAP) > board.clientHeight;
    return { cols, w, h, tall };
  };
  // Use the full width unless the grid will be tall enough to bring up a scrollbar.
  let g = grid(rightEdge(false) - GAP);
  if (g.tall) g = grid(rightEdge() - GAP);
  arrange(notes.map((n, i) => {
    n.w = g.w;
    n.h = g.h;
    return [n, GAP + (i % g.cols) * (g.w + GAP), GAP + Math.floor(i / g.cols) * (g.h + GAP)];
  }));
}

// Diagonal stack in the current front-to-back order. When the next note would pass the right edge,
// a new cascade starts at the left, below everything in the one before.
function cascade() {
  const right = rightEdge();
  const order = [...notes].sort((a, b) => a.z - b.z);
  const out = [];
  let top = GAP, x = GAP, y = GAP, bottom = GAP;
  order.forEach((n, i) => {
    if (x > GAP && x + n.w > right) {
      top = bottom + GAP;
      x = GAP;
      y = top;
    }
    n.z = i + 1;
    out.push([n, x, y]);
    bottom = Math.max(bottom, y + n.h);
    x += STEP;
    y += STEP;
  });
  arrange(out);
}

// ---------- actions ----------

function addNote(x, y) {
  const n = normalize({ id: uid(), color: newColor, x, y, z: topZ() + 1, updated: Date.now() }, notes.length);
  notes.push(n);
  const el = noteEl(n);
  board.append(el);
  updateEmpty();
  save();
  el.querySelector('textarea').focus();
  return n;
}

function remove(n, el) {
  if (n.text.trim() && !confirm('Delete this note?')) return;
  notes = notes.filter((o) => o.id !== n.id);
  el.remove();
  updateEmpty();
  save();
}

document.getElementById('new').addEventListener('click', () => {
  const step = (notes.length % 8) * 24;
  addNote(board.scrollLeft + 24 + step, board.scrollTop + 24 + step);
});

board.addEventListener('dblclick', (e) => {
  if (e.target !== board && e.target !== empty) return;
  const r = board.getBoundingClientRect();
  addNote(
    Math.max(0, e.clientX - r.left + board.scrollLeft - SIZE.w / 2),
    Math.max(0, e.clientY - r.top + board.scrollTop - 16),
  );
});

function removeAll() {
  if (!notes.length || !confirm(`Remove all ${notes.length} notes?`)) return;
  notes = [];
  render();
  flush();
}

menu([
  { label: 'Tile notes', enabled: () => notes.length > 0, run: tile },
  { label: 'Fit notes', enabled: () => notes.length > 0, run: fit },
  { label: 'Cascade notes', enabled: () => notes.length > 0, run: cascade },
  { label: 'Remove all', danger: true, enabled: () => notes.length > 0, run: removeAll },
]);

// Color for new notes.
const swatches = document.querySelector('.swatches');
COLORS.forEach((c, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'swatch';
  b.style.background = c;
  b.title = COLOR_NAMES[i];
  b.setAttribute('role', 'radio');
  b.setAttribute('aria-label', COLOR_NAMES[i]);
  b.setAttribute('aria-checked', String(c === newColor));
  b.addEventListener('click', () => {
    newColor = c;
    swatches.querySelectorAll('.swatch').forEach((s) => s.setAttribute('aria-checked', String(s === b)));
  });
  swatches.append(b);
});

notes = await load();
render();

// Test hook: lets an automated check reach the app's state without touching it otherwise.
window.__stickyNotes = { get notes() { return notes; }, addNote, flush, tile, fit, cascade, APP, KEY, ready: true };
