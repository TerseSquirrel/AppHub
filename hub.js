// AppHub page: one card per app, built from the registry, sorted by most recently used
// (never-used apps follow alphabetically),
// with a fuzzy search box on top.

import { APPS } from './apps/_shared/registry.js';
import * as store from './apps/_shared/store.js';

const list = document.getElementById('apps');
const q = document.getElementById('q');
const none = document.getElementById('none');
let recent = {};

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
  const byRecent = (a, b) => (recent[b.id] || 0) - (recent[a.id] || 0) || a.name.localeCompare(b.name);
  let shown = APPS.map((app) => ({ app, r: query ? rank(app, query) : { score: 0, nameHits: new Set() } }))
    .filter((x) => x.r)
    .sort((x, y) => y.r.score - x.r.score || byRecent(x.app, y.app));

  list.replaceChildren(
    ...shown.map(({ app, r }) => {
      const link = Object.assign(document.createElement('a'), { className: 'card', href: app.path });
      link.dataset.id = app.id;
      link.append(nameWithMarks(app.name, r.nameHits), Object.assign(document.createElement('span'), { textContent: app.blurb }));
      const li = document.createElement('li');
      li.append(link);
      return li;
    }),
  );
  none.hidden = shown.length > 0;
}

async function loadRecent() {
  try {
    recent = await store.recent();
  } catch {
    recent = {}; // storage unavailable: fall back to registry order
  }
  render();
}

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
