# AppHub

A collection of small, client-side-only web apps. No server, no build step, no backend: every app runs entirely in the browser.

Live at https://tersesquirrel.com/AppHub/

## Run

The apps use ES modules, so serve the folder over HTTP (opening `index.html` from disk won't load them):

```sh
bunx serve .
```

## Layout

- `index.html`, `hub.js`: hub page with app cards
- `backup.html`, `backup.js`: backup and restore for every app's data
- `apps/<id>/`: one folder per app
- `apps/_shared/store.js`: the one storage module every app uses
- `apps/_shared/registry.js`: the list of apps; the hub builds its cards from it
- `apps/_shared/base.css`: shared look (colors, toolbar, footer, buttons); apps link it before their own CSS
- `apps/_shared/menu.js`, `menu.css`: the ☰ menu at the right end of each app’s toolbar button row (and on the hub, the sort order)
- `apps/_shared/reorder.js`: drag-to-reorder mode for a list of cards, started from the menu
- `manifest.webmanifest`, `apps/_shared/icon*`: the hub’s page icon and home-screen icons
- `apps/<id>/manifest.webmanifest`: each app’s own manifest, so a pinned app opens itself; an app with its own icon keeps it in `apps/<id>/icons/`

## Storage

All apps share one IndexedDB database (`apphub`, object store `kv`) through `apps/_shared/store.js`. Records are keyed by `[app, key]`, so a new app needs no schema change. Other tabs hear about changes over a `BroadcastChannel`.

```js
import * as store from '../_shared/store.js';

await store.set('my-app', 'state', { anything: 'JSON-safe' });
const state = await store.get('my-app', 'state');
store.subscribe('my-app', () => reload()); // another tab or a hub import changed it
```

Rules for apps:

- Store data only through `store.js`, never `localStorage`, so the suite backup covers it.
- Values must be JSON-safe, so backups round-trip.
- No backup UI inside apps: `backup.html`, linked from the hub, exports and imports any set of apps.
- Call `store.markUsed(APP)` once at startup. The hub sorts apps by most recently used, then alphabetically.

## Adding an app

1. Create `apps/<id>/` with its own `index.html`.
2. Add one entry to `apps/_shared/registry.js`.
3. Add a row to the table below, in alphabetical order.

## Apps

| App | What it does |
|---|---|
| [About](apps/about/) | Version, copyright and links. The version lives in `apps/_shared/version.js`. |
| [Interval Timer](apps/interval-timer/) | Work and break intervals with sets, prepare and cooldown, beeps and a fullscreen run screen. Based on [damonachey/IntervalTimer](https://github.com/damonachey/IntervalTimer). |
| [Sticky Notes](apps/sticky-notes/) | Drag, resize and color notes; tile, fit or cascade them from the menu. |
| [Tasks](apps/tasks/) | To-do list with optional due dates; sorted by due date or your own order, done tasks collapse to the bottom. |
| [Time Tracker](apps/time-tracker/) | Named stopwatches, one running at a time. Based on [damonachey/TimeTracker](https://github.com/damonachey/TimeTracker). |
| [Unit Price](apps/unit-price/) | Compare price per unit across items; the cheapest is labelled Best. |

## License

[MIT](LICENSE)
