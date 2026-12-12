// Unit Price: compare price per unit across items and label the best deal.
// Items live in the shared AppHub store so a half-done comparison survives a reload.

import * as store from '../_shared/store.js';
import { menu } from '../_shared/menu.js';
import { startReorder, reordering, inOrder } from '../_shared/reorder.js';

const APP = 'unit-price';
const KEY = 'items';
store.markUsed(APP);

const $ = (id) => document.getElementById(id);
const list = $('items');

let items = [];
let saveTimer;
let statusTimer;

// ---------- helpers ----------

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

function status(msg) {
  $('status').textContent = msg;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => ($('status').textContent = ''), 4000);
}

const blank = () => ({ id: uid(), name: '', units: '', price: '' });

// Accepts "1.5", "1,5", " 2 " and a leading currency sign. Returns a positive number or null.
export function parse(text) {
  const s = String(text ?? '').trim().replace(/^[^\d.,-]+/, '').replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Enough digits to tell close prices apart without a wall of decimals.
export function fmt(v) {
  if (v >= 100) return v.toFixed(2);
  if (v >= 1) return v.toFixed(3);
  return v.toPrecision(3);
}

// ---------- storage ----------

function normalize(x) {
  return {
    id: typeof x.id === 'string' ? x.id : uid(),
    name: typeof x.name === 'string' ? x.name.slice(0, 60) : '',
    units: typeof x.units === 'string' || typeof x.units === 'number' ? String(x.units) : '',
    price: typeof x.price === 'string' || typeof x.price === 'number' ? String(x.price) : '',
  };
}

async function load() {
  try {
    const data = await store.get(APP, KEY);
    const got = Array.isArray(data) ? data.filter((x) => x && typeof x === 'object').map(normalize) : [];
    while (got.length < 2) got.push(blank()); // always at least two to compare
    return got;
  } catch (e) {
    status('Could not read saved items: ' + e.message);
    return [blank(), blank()];
  }
}

function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  return store.set(APP, KEY, items).catch((e) => status('Could not save: ' + e.message));
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 300);
}

addEventListener('pagehide', () => saveTimer && saveNow());

store.subscribe(APP, async () => {
  if (reordering() || list.contains(document.activeElement)) return; // don't yank what's being typed or dragged
  items = await load();
  render();
});

// ---------- compare ----------

// Per-unit price for every item that has both numbers; the lowest is best (ties all win).
function compare() {
  const per = new Map();
  for (const it of items) {
    const u = parse(it.units);
    const p = parse(it.price);
    if (u && p) per.set(it.id, p / u);
  }
  const best = per.size >= 2 ? Math.min(...per.values()) : null;
  return { per, best };
}

// Only the result lines change while typing, so focus and the caret never move.
function update() {
  const { per, best } = compare();
  for (const li of list.children) {
    const id = li.dataset.id;
    const v = per.get(id);
    const perEl = li.querySelector('.per');
    const tag = li.querySelector('.tag');
    const isBest = v != null && best != null && Math.abs(v - best) <= best * 1e-9;
    li.classList.toggle('best', isBest);
    if (v == null) {
      perEl.replaceChildren('Enter units and price');
      tag.className = 'tag';
      tag.textContent = '';
      continue;
    }
    perEl.replaceChildren(el('b', { textContent: fmt(v) }), ' per unit');
    if (isBest) {
      tag.className = 'tag best';
      tag.textContent = 'Best';
    } else if (best != null) {
      tag.className = 'tag worse';
      tag.textContent = `+${Math.round(((v - best) / best) * 100) || '<1'}%`;
    } else {
      tag.className = 'tag';
      tag.textContent = '';
    }
  }
  for (const li of list.children) {
    const it = items.find((x) => x.id === li.dataset.id);
    for (const k of ['units', 'price']) {
      const inp = li.querySelector(`input[name="${k}"]`);
      inp.setAttribute('aria-invalid', String(it[k].trim() !== '' && parse(it[k]) === null));
    }
  }
}

// ---------- render ----------

function row(it, i) {
  const name = el('input', { type: 'text', className: 'name', value: it.name, placeholder: `Item ${i + 1}`, maxLength: 60 });
  name.setAttribute('aria-label', `Item ${i + 1} name`);
  name.addEventListener('input', () => {
    it.name = name.value;
    save();
  });

  const del = el('button', { type: 'button', className: 'del', textContent: '✕', title: 'Remove' });
  del.setAttribute('aria-label', `Remove ${it.name || `item ${i + 1}`}`);
  del.hidden = items.length <= 2;
  del.addEventListener('click', () => {
    items = items.filter((x) => x !== it);
    saveNow();
    render();
  });

  const field = (k, label) => {
    const inp = el('input', { type: 'text', name: k, inputMode: 'decimal', value: it[k], autocomplete: 'off' });
    inp.addEventListener('input', () => {
      it[k] = inp.value;
      update();
      save();
    });
    inp.addEventListener('focus', () => inp.select());
    return el('label', {}, label, inp);
  };

  const li = el(
    'li',
    { className: 'item' },
    el('div', { className: 'item-head' }, name, del),
    el('div', { className: 'inputs' }, field('units', 'Units'), field('price', 'Price')),
    el('div', { className: 'result' }, el('span', { className: 'per' }), el('span', { className: 'tag' })),
  );
  li.dataset.id = it.id;
  return li;
}

function render() {
  list.replaceChildren(...items.map(row));
  update();
}

$('add').addEventListener('click', () => {
  items.push(blank());
  saveNow();
  render();
  list.lastElementChild.querySelector('input[name="units"]').focus();
});

const hasInput = () => items.some((x) => x.name || x.units || x.price);

function clearAll() {
  if (hasInput() && !confirm('Clear all items?')) return;
  items = [blank(), blank()];
  saveNow();
  render();
  list.querySelector('input[name="units"]').focus();
}

function reorder() {
  startReorder(list, {
    onDone(ids) {
      items = inOrder(items, ids);
      saveNow();
      render();
    },
    onCancel: render,
  });
}

menu([
  { label: 'Reorder', enabled: () => items.length > 1, run: reorder },
  { label: 'Clear all', danger: true, enabled: hasInput, run: clearAll },
]);

items = await load();
render();

// Test hook: lets an automated check reach the app's state.
window.__unitPrice = { get items() { return items; }, parse, fmt, ready: true };
