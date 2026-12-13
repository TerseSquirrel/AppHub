// AppHub page: one card per app, built from the registry, with a fuzzy search box on top.
// The menu picks the order: most recently used (never-used apps follow alphabetically),
// alphabetical, or a custom order set by dragging. The choice is kept in hub/sort and hub/order.
// "Show descriptions" (on by default, kept in hub/blurbs) can hide the blurbs for a compact list.

import { APPS } from './apps/_shared/registry.js';
import * as store from './apps/_shared/store.js';
import { menu } from './apps/_shared/menu.js';
import { startReorder, reordering } from './apps/_shared/reorder.js';

const list = document.getElementById('apps');
const q = document.getElementById('q');
const none = document.getElementById('none');
let recent = {};
let sort = 'recent'; // 'recent' | 'alpha' | 'manual'
let order = []; // app ids, for the custom sort
let blurbs = true; // show each app's description under its name (hub/blurbs)

// ---------- fuzzy matching ----------

// Match the letters of `term` in order inside `text` (case-insensitive). Returns null when
// they are not all there, else { score, hits } where hits are the matched character indexes.
// Consecutive letters, word starts and an exact substring score higher; gaps score lower.
export function fuzzy(term, text) {
  const t = text.toLowerCase();
  const exact = t.indexOf(term);
  if (exact >= 0) {
    const atWord = exact === 0 || /[^a-z0-9]/.test(t[exact - 1]);
    return { score: 10 + term.length * 4 + (atWord ? 6 : 0), hits: [...term].map((_, i) => exact + i) };
  }
  let from = 0;
  let prev = -2;
  let score = 0;
  const hits = [];
  for (const ch of term) {
    const i = t.indexOf(ch, from);
    if (i < 0) return null;
    score += 1;
    if (i === prev + 1) score += 3;
    if (i === 0 || /[^a-z0-9]/.test(t[i - 1])) score += 4;
    score -= Math.min(i - from, 8) * 0.25;
    hits.push(i);
    prev = i;
    from = i + 1;
  }
  return { score, hits };
}

// Every whitespace-separated term must match the name or the blurb; name matches count double.
function rank(app, query) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  let total = 0;
  const nameHits = new Set();
  for (const term of terms) {
    const n = fuzzy(term, app.name);
    const b = fuzzy(term, app.blurb);
    if (!n && !b) return null;
    const ns = n ? n.score * 2 : -Infinity;
    const bs = b ? b.score : -Infinity;
    if (ns >= bs) n.hits.forEach((h) => nameHits.add(h));
    total += Math.max(ns, bs);
  }
  return { score: total, nameHits };
}

// ---------- render ----------

function nameWithMarks(name, hits) {
  const strong = document.createElement('strong');
  if (!hits.size) {
    strong.textContent = name;
    return strong;
  }
  [...name].forEach((ch, i) => {
    if (hits.has(i)) strong.append(Object.assign(document.createElement('mark'), { textContent: ch }));
    else strong.append(ch);
  });
  return strong;
}

function render() {
  const query = q.value.trim();
  const byName = (a, b) => a.name.localeCompare(b.name);
  const byRecent = (a, b) => (recent[b.id] || 0) - (recent[a.id] || 0) || byName(a, b);
  // Apps added after the custom order was saved go at the end, alphabetically.
  const pos = (a) => { const i = order.indexOf(a.id); return i < 0 ? Infinity : i; };
  const byManual = (a, b) => pos(a) - pos(b) || byName(a, b);
  const byOrder = { recent: byRecent, alpha: byName, manual: byManual }[sort] || byRecent;
  let shown = APPS.map((app) => ({ app, r: query ? rank(app, query) : { score: 0, nameHits: new Set() } }))
    .filter((x) => x.r)
    .sort((x, y) => y.r.score - x.r.score || byOrder(x.app, y.app));

  list.replaceChildren(
    ...shown.map(({ app, r }) => {
      const link = Object.assign(document.createElement('a'), { className: 'card', href: app.path });
      link.dataset.id = app.id;
      link.append(nameWithMarks(app.name, r.nameHits), Object.assign(document.createElement('span'), { textContent: app.blurb }));
      const li = document.createElement('li');
      li.dataset.id = app.id;
      li.append(link);
      return li;
    }),
  );
  none.hidden = shown.length > 0;
  list.classList.toggle('compact', !blurbs);
}

async function loadRecent() {
  if (reordering()) return; // a drag is in progress; Done or Cancel redraws
  try {
    recent = await store.recent();
    const s = await store.get('hub', 'sort');
    sort = ['recent', 'alpha', 'manual'].includes(s) ? s : 'recent';
    const o = await store.get('hub', 'order');
    order = Array.isArray(o) ? o.filter((x) => typeof x === 'string') : [];
    blurbs = (await store.get('hub', 'blurbs')) !== false;
  } catch {
    recent = {}; // storage unavailable: fall back to registry order
  }
  render();
}

function setSort(s) {
  sort = s;
  render();
  store.set('hub', 'sort', s).catch(() => {});
}

function toggleBlurbs() {
  blurbs = !blurbs;
  render();
  store.set('hub', 'blurbs', blurbs).catch(() => {});
}

function reorder() {
  if (q.value) {
    q.value = ''; // reorder the whole list, not a search result
    render();
  }
  startReorder(list, {
    onDone(ids) {
      order = ids;
      sort = 'manual';
      render();
      store.set('hub', 'order', ids).then(() => store.set('hub', 'sort', 'manual')).catch(() => {});
    },
    onCancel: render,
  });
}

menu(
  [
    { label: 'Last used', checked: () => sort === 'recent', run: () => setSort('recent') },
    { label: 'Alphabetical', checked: () => sort === 'alpha', run: () => setSort('alpha') },
    { label: 'Custom order', checked: () => sort === 'manual', enabled: () => order.length > 0, run: () => setSort('manual') },
    { label: 'Reorder…', run: reorder },
    { label: 'Show descriptions', toggle: true, checked: () => blurbs, run: toggleBlurbs },
  ],
  document.querySelector('.title-row'),
);

q.addEventListener('input', render);
q.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const first = list.querySelector('a.card');
    if (first) location.href = first.href;
  } else if (e.key === 'Escape') {
    q.value = '';
    render();
  }
});

// "/" jumps to the search box from anywhere on the page.
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement !== q && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    q.focus();
  }
});

// Coming back with the Back button can restore this page from cache; refresh the order then.
addEventListener('pageshow', (e) => e.persisted && loadRecent());
store.subscribe('hub', loadRecent);

render();
await loadRecent();

window.__hub = { ready: true, fuzzy, reload: loadRecent };
