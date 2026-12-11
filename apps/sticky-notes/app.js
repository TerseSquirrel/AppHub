// Sticky Notes: client-side only. State is an array of notes kept in localStorage.

const KEY = 'apphub.sticky.v1';
const COLORS = ['#fff59d', '#ffccbc', '#c5e1a5', '#b3e5fc', '#e1bee7'];
const COLOR_NAMES = ['Yellow', 'Orange', 'Green', 'Blue', 'Purple'];
const SIZE = { w: 200, h: 200 };

const board = document.getElementById('board');
const empty = document.getElementById('empty');
const statusEl = document.getElementById('status');

let notes = load();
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
    w: num(n.w, SIZE.w, 120),
    h: num(n.h, SIZE.h, 100),
    z: num(n.z, i + 1),
    updated: num(n.updated, Date.now()),
  };
}

function parseNotes(data) {
  const list = Array.isArray(data) ? data : data && Array.isArray(data.notes) ? data.notes : null;
  if (!list) return null;
  return list.filter((n) => n && typeof n === 'object').map(normalize);
}

function load() {
  try {
    return parseNotes(JSON.parse(localStorage.getItem(KEY))) || [];
  } catch {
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
  try {
    localStorage.setItem(KEY, JSON.stringify(notes));
  } catch {
    status('Could not save: browser storage is full or blocked.');
  }
}

addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flush();
});

// Another tab changed the notes: reload them, keeping the caret where it was.
addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  const active = document.activeElement;
  const id = active && active.closest && active.closest('.note')?.dataset.id;
  const sel = id && active.tagName === 'TEXTAREA' ? [active.selectionStart, active.selectionEnd] : null;
  notes = load();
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
    if (!el.isConnected || (w === n.w && h === n.h)) return;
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

// Export / import as JSON.
document.getElementById('export').addEventListener('click', () => {
  flush();
  const data = { app: 'apphub-sticky-notes', version: 1, exported: new Date().toISOString(), notes };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `sticky-notes-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status(`Exported ${notes.length} note${notes.length === 1 ? '' : 's'}.`);
});

const fileInput = document.getElementById('import-file');
document.getElementById('import').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  fileInput.value = '';
  if (!file) return;
  let incoming;
  try {
    incoming = parseNotes(JSON.parse(await file.text()));
  } catch {
    incoming = null;
  }
  if (!incoming) {
    status('That file is not a Sticky Notes export.');
    return;
  }
  // Merge by id: imported notes replace notes with the same id, the rest are added on top.
  const byId = new Map(notes.map((n) => [n.id, n]));
  let z = topZ();
  for (const n of incoming) byId.set(n.id, { ...n, z: ++z });
  notes = [...byId.values()];
  render();
  flush();
  status(`Imported ${incoming.length} note${incoming.length === 1 ? '' : 's'}.`);
});

render();

// Test hook: lets an automated check reach the app's state without touching it otherwise.
window.__stickyNotes = { get notes() { return notes; }, addNote, flush, KEY };
