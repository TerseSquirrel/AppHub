// App menu: a ☰ button at the right end of the toolbar's action row (under the "← AppHub" link)
// that opens a short list of app actions.
//
//   import { menu } from '../_shared/menu.js';
//   menu([{ label: 'Remove all', danger: true, enabled: () => notes.length > 0, run: removeAll }]);
//
// `enabled` is checked every time the menu opens, so items grey out when they have nothing to act on.
// `checked` (optional) makes an item a radio choice, ticked when it returns true.
// Add `toggle: true` to make it an on/off checkbox instead of a radio choice.
// A page with no toolbar (the hub itself) passes `host`, the element the menu goes into.

export function menu(items, host) {
  const nav = Object.assign(document.createElement('div'), { className: 'nav' });
  // Sit in the existing action row so the toolbar keeps its height.
  (host || document.querySelector('.toolbar .actions') || document.querySelector('.toolbar .title-row')).append(nav);

  const btn = Object.assign(document.createElement('button'), { type: 'button', className: 'menu-btn', textContent: '☰', title: 'Menu' });
  btn.setAttribute('aria-label', 'Menu');
  btn.setAttribute('aria-haspopup', 'menu');
  btn.setAttribute('aria-expanded', 'false');

  const list = Object.assign(document.createElement('div'), { className: 'menu', hidden: true });
  list.setAttribute('role', 'menu');
  nav.append(btn, list);

  const enabledItems = () => [...list.querySelectorAll('.menu-item:not(:disabled)')];

  function close(refocus) {
    if (list.hidden) return;
    list.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    if (refocus) btn.focus();
  }

  function open() {
    list.replaceChildren(
      ...items.map((it) => {
        const b = Object.assign(document.createElement('button'), {
          type: 'button',
          className: 'menu-item' + (it.danger ? ' danger' : ''),
          textContent: it.label,
          disabled: it.enabled ? !it.enabled() : false,
        });
        b.setAttribute('role', it.checked ? (it.toggle ? 'menuitemcheckbox' : 'menuitemradio') : 'menuitem');
        if (it.checked) b.setAttribute('aria-checked', String(Boolean(it.checked())));
        b.addEventListener('click', () => {
          close(false);
          it.run();
        });
        return b;
      }),
    );
    list.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    enabledItems()[0]?.focus();
  }

  btn.addEventListener('click', () => (list.hidden ? open() : close(true)));

  document.addEventListener('pointerdown', (e) => {
    if (!nav.contains(e.target)) close(false);
  });

  list.addEventListener('keydown', (e) => {
    const all = enabledItems();
    const i = all.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      all[(i + step + all.length) % all.length]?.focus();
    } else if (e.key === 'Tab') {
      close(false);
    }
  });

  return { close: () => close(false) };
}
