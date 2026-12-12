// Tasks: a to-do list kept in the shared AppHub store.
//
// A task is { id, text, done, due, doneAt }: due is a local date 'YYYY-MM-DD' or null, doneAt the
// epoch ms it was checked off. Open tasks show by due date (the default) or in the order you give
// them (the ☰ menu choice, saved as `sort`); done tasks sit in a collapsed list at the bottom, most recently
// done first.

import * as store from '../_shared/store.js';
import { menu } from '../_shared/menu.js';
import { startReorder, reordering, inOrder } from '../_shared/reorder.js';

const APP = 'tasks';
store.markUsed(APP);
const KEY = 'tasks';
const SORT_KEY = 'sort'; // 'due' (default) | 'manual'

const $ = (id) => document.getElementById(id);
const openList = $('tasks');
const doneList = $('done');
const doneBox = $('done-box');
const empty = $('empty');
const statusEl = $('status');

let tasks = [];
let sort = 'due';
let statusTimer;

// ---------- storage ----------

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

function normalize(t) {
  const done = t.done === true;
  return {
    id: typeof t.id === 'string' && t.id ? t.id : uid(),
    text: typeof t.text === 'string' ? t.text : '',
    done,
    due: isDate(t.due) ? t.due : null,
    doneAt: done && typeof t.doneAt === 'number' && Number.isFinite(t.doneAt) ? t.doneAt : done ? 0 : null,
  };
}

async function load() {
  try {
    const data = await store.get(APP, KEY);
    return Array.isArray(data) ? data.filter((t) => t && typeof t === 'object').map(normalize) : [];
  } catch (e) {
    status('Could not read saved tasks: ' + e.message);
    return [];
  }
}

async function loadSort() {
  return (await store.get(APP, SORT_KEY).catch(() => null)) === 'manual' ? 'manual' : 'due';
}

function setSort(v) {
  sort = v;
  store.set(APP, SORT_KEY, v).catch((e) => status('Could not save: ' + e.message));
  render();
}

function save() {
  return store.set(APP, KEY, tasks).catch((e) => status('Could not save: ' + e.message));
}

const editing = () => !!document.querySelector('.task.editing');

store.subscribe(APP, async () => {
  if (reordering() || editing()) return; // don't yank an edit or a drag; the next save wins
  tasks = await load();
  sort = await loadSort();
  render();
});

// ---------- dates ----------

function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function dueLabel(due) {
  const today = localDate();
  const tomorrow = localDate(new Date(Date.now() + 864e5));
  if (due === today) return { text: 'Today', cls: 'today' };
  if (due === tomorrow) return { text: 'Tomorrow', cls: '' };
  const [y, m, d] = due.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const opts = { month: 'short', day: 'numeric', ...(y !== new Date().getFullYear() && { year: 'numeric' }) };
  return { text: date.toLocaleDateString(undefined, opts), cls: due < today ? 'overdue' : '' };
}

// ---------- rendering ----------

function status(msg) {
  statusEl.textContent = msg;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => (statusEl.textContent = ''), 4000);
}

// Open tasks as shown: your order, or by due date (soonest first; undated ones after, in your order).
const open = () => {
  const list = tasks.filter((t) => !t.done);
  if (sort !== 'due') return list;
  return list.map((t, i) => [t, i]).sort(([a, i], [b, j]) =>
    a.due && b.due ? a.due.localeCompare(b.due) || i - j : a.due ? -1 : b.due ? 1 : i - j).map(([t]) => t);
};
const done = () => tasks.filter((t) => t.done).sort((a, b) => b.doneAt - a.doneAt);

function render() {
  openList.replaceChildren(...open().map(row));
  const d = done();
  doneList.replaceChildren(...d.map(row));
  $('done-count').textContent = d.length;
  doneBox.hidden = d.length === 0;
  empty.hidden = open().length > 0;
}

function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

function iconButton(cls, label, text, onClick) {
  const b = el('button', { type: 'button', className: 'icon ' + cls, textContent: text, title: label });
  b.setAttribute('aria-label', label);
  b.addEventListener('click', onClick);
  return b;
}

function row(t) {
  const li = el('li', { className: 'task' + (t.done ? ' done' : '') });
  li.dataset.id = t.id;

  const check = el('input', { type: 'checkbox', checked: t.done, className: 'check' });
  check.setAttribute('aria-label', (t.done ? 'Mark not done: ' : 'Mark done: ') + t.text);
  check.addEventListener('change', () => setDone(t, check.checked));

  const text = el('span', { className: 'text', textContent: t.text });
  text.addEventListener('click', () => !t.done && edit(li, t));

  li.append(check, text);
  if (t.due) {
    const { text: label, cls } = dueLabel(t.due);
    li.append(el('span', { className: 'due ' + (t.done ? '' : cls), textContent: label, title: 'Due ' + t.due }));
  }
  if (!t.done) li.append(iconButton('edit', `Edit ${t.text}`, '✎', () => edit(li, t)));
  li.append(iconButton('del', `Delete ${t.text}`, '✕', () => remove(t)));
  return li;
}

// Swap a row for text and date inputs. Enter or leaving the row saves; Escape (or no text) cancels.
// `isNew` adds the task only if it is saved.
function edit(li, t, isNew = false) {
  if (editing()) return;
  li.classList.add('editing');
  const text = el('input', { type: 'text', value: t.text, className: 'edit-text', maxLength: 500, placeholder: 'Task' });
  text.setAttribute('aria-label', 'Task');
  const due = el('input', { type: 'date', value: t.due || '', className: 'edit-due' });
  due.setAttribute('aria-label', 'Due date');
  li.replaceChildren(text, due);
  text.focus();
  text.select();

  let finished = false;
  const finish = (commit) => {
    if (finished) return;
    finished = true;
    const v = text.value.trim();
    if (commit && v) {
      t.text = v;
      t.due = isDate(due.value) ? due.value : null;
      if (isNew) tasks.push(t);
      save();
    }
    render();
  };
  li.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  });
  li.addEventListener('focusout', (e) => {
    if (!li.contains(e.relatedTarget)) finish(true);
  });
}

function setDone(t, isDone) {
  t.done = isDone;
  t.doneAt = isDone ? Date.now() : null;
  if (!isDone) {
    // Back to the end of the open list.
    tasks = [...tasks.filter((o) => o !== t), t];
  }
  save();
  render();
}

function remove(t) {
  if (!confirm(`Delete the task "${t.text}"?`)) return;
  tasks = tasks.filter((o) => o !== t);
  save();
  render();
}

// ---------- adding ----------

$('add').addEventListener('click', () => {
  const editingText = document.querySelector('.task.editing .edit-text');
  if (editingText) return editingText.focus();
  const t = normalize({ id: uid(), text: '', done: false, due: null });
  const li = el('li', { className: 'task' });
  openList.append(li);
  empty.hidden = true;
  li.scrollIntoView({ block: 'nearest' });
  edit(li, t, true);
});

// ---------- menu ----------

function reorder() {
  startReorder(openList, {
    onDone(ids) {
      const ordered = inOrder(open(), ids);
      tasks = [...ordered, ...tasks.filter((t) => t.done)];
      save();
      setSort('manual'); // a hand-made order only shows in manual order
    },
    onCancel: render,
  });
}

function clearDone() {
  const n = done().length;
  if (!n || !confirm(`Delete ${n} done task${n === 1 ? '' : 's'}?`)) return;
  tasks = tasks.filter((t) => !t.done);
  save();
  render();
}

function removeAll() {
  if (!tasks.length || !confirm(`Delete all ${tasks.length} tasks?`)) return;
  tasks = [];
  save();
  render();
}

menu([
  { label: 'By due date', checked: () => sort === 'due', run: () => setSort('due') },
  { label: 'Your order', checked: () => sort === 'manual', run: () => setSort('manual') },
  { label: 'Reorder', enabled: () => open().length > 1 && !editing(), run: reorder },
  { label: 'Clear done', enabled: () => done().length > 0, run: clearDone },
  { label: 'Remove all', danger: true, enabled: () => tasks.length > 0, run: removeAll },
]);

tasks = await load();
sort = await loadSort();
render();

// Overdue and "Today" labels move at midnight.
let today = localDate();
setInterval(() => {
  if (localDate() !== today && !editing() && !reordering()) {
    today = localDate();
    render();
  }
}, 60_000);

// Test hook: lets an automated check reach the app's state without touching it otherwise.
window.__tasks = { get tasks() { return tasks; }, get sort() { return sort; }, APP, KEY, ready: true };
