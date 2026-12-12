// Reorder mode for a one-column list of cards. It starts from the app menu and stays on until
// Done (keep the new order) or Cancel / Escape (put it back). While it is on, every card can be
// dragged by mouse or touch, and a focused card moves with ↑ / ↓; the cards' own controls are off.
//
//   import { startReorder, reordering } from '../_shared/reorder.js';
//   startReorder(list, { onDone: (ids) => applyOrder(ids), onCancel: render });
//
// Each child of `list` must carry data-id. onDone gets the ids in their new order.

let current = null;

export const reordering = () => current !== null;

export function startReorder(list, { onDone, onCancel }) {
  if (current || list.children.length < 2) return;

  const bar = document.createElement('div');
  bar.className = 'reorder-bar';
  const hint = Object.assign(document.createElement('span'), { textContent: 'Drag to reorder.' });
  const cancel = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Cancel' });
  const done = Object.assign(document.createElement('button'), { type: 'button', className: 'primary', textContent: 'Done' });
  bar.append(hint, cancel, done);
  list.before(bar);

  document.body.classList.add('reordering');
  list.classList.add('reorder-list');
  const cards = () => [...list.children];
  for (const c of cards()) c.tabIndex = 0;
  const scroller = scrollParent(list);

  let drag = null;

  // Put the dragged card under the pointer, then swap it past any card the pointer is over.
  function follow() {
    const { item, grabY } = drag;
    item.style.transform = '';
    const target = cards().find((c) => {
      if (c === item) return false;
      const r = c.getBoundingClientRect();
      return drag.y >= r.top && drag.y <= r.bottom;
    });
    if (target) {
      const all = cards();
      if (all.indexOf(item) < all.indexOf(target)) target.after(item);
      else target.before(item);
    }
    item.style.transform = `translateY(${drag.y - grabY - item.getBoundingClientRect().top}px)`;
  }

  function onMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    drag.y = e.clientY;
    follow();
  }

  function onUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    clearInterval(drag.scroll);
    drag.item.classList.remove('dragging');
    drag.item.style.transform = '';
    drag = null;
    removeEventListener('pointermove', onMove);
    removeEventListener('pointerup', onUp);
    removeEventListener('pointercancel', onUp);
  }

  function onDown(e) {
    const item = e.target.closest('.reorder-list > *');
    if (!item || drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    item.focus({ preventScroll: true });
    drag = { item, id: e.pointerId, y: e.clientY, grabY: e.clientY - item.getBoundingClientRect().top };
    item.classList.add('dragging');
    // Near the top or bottom edge of the scroll area, keep scrolling so long lists still work.
    drag.scroll = setInterval(() => {
      const r = scroller.getBoundingClientRect();
      const top = Math.max(r.top, 0);
      const bottom = Math.min(r.bottom, innerHeight);
      const dy = drag.y < top + 48 ? -12 : drag.y > bottom - 48 ? 12 : 0;
      if (dy) {
        scroller.scrollBy(0, dy);
        follow();
      }
    }, 30);
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onUp);
  }

  function onKey(e) {
    const item = e.target.closest?.('.reorder-list > *');
    if (item && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      if (e.key === 'ArrowUp') item.previousElementSibling?.before(item);
      else item.nextElementSibling?.after(item);
      item.focus();
      item.scrollIntoView({ block: 'nearest' });
    }
  }

  function onEscape(e) {
    if (e.key === 'Escape') finish(false);
  }

  function finish(keep) {
    if (drag) onUp({ pointerId: drag.id });
    const ids = cards().map((c) => c.dataset.id);
    bar.remove();
    document.body.classList.remove('reordering');
    list.classList.remove('reorder-list');
    for (const c of cards()) c.removeAttribute('tabindex');
    list.removeEventListener('pointerdown', onDown);
    list.removeEventListener('keydown', onKey);
    document.removeEventListener('keydown', onEscape);
    current = null;
    if (keep) onDone(ids);
    else onCancel();
  }

  list.addEventListener('pointerdown', onDown);
  list.addEventListener('keydown', onKey);
  document.addEventListener('keydown', onEscape);
  cancel.addEventListener('click', () => finish(false));
  done.addEventListener('click', () => finish(true));
  current = { finish };
  list.firstElementChild.focus({ preventScroll: true });
}

// The nearest ancestor that scrolls, or the page itself.
function scrollParent(node) {
  for (let n = node.parentElement; n && n !== document.body; n = n.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(n).overflowY)) return n;
  }
  return document.scrollingElement;
}

// Rebuild `items` (objects with .id) in the order of `ids`; anything not listed keeps its place at the end.
export function inOrder(items, ids) {
  const pos = new Map(ids.map((id, i) => [id, i]));
  return [...items].sort((a, b) => (pos.get(a.id) ?? Infinity) - (pos.get(b.id) ?? Infinity));
}
