// Every app in the suite. Adding an app = one entry here; the hub builds its cards
// and backup labels from this list. `id` is the app's storage id in _shared/store.js.

export const APPS = [
  {
    id: 'sticky-notes',
    name: 'Sticky Notes',
    path: 'apps/sticky-notes/',
    blurb: 'Drag, resize and color notes. Saved in your browser.',
  },
  {
    id: 'time-tracker',
    name: 'Time Tracker',
    path: 'apps/time-tracker/',
    blurb: 'Named stopwatches, one running at a time. Keeps counting when the tab is closed.',
  },
  {
    id: 'interval-timer',
    name: 'Interval Timer',
    path: 'apps/interval-timer/',
    blurb: 'Work and break intervals with sets, a prepare countdown and beeps.',
  },
  {
    id: 'unit-price',
    name: 'Unit Price',
    path: 'apps/unit-price/',
    blurb: 'Compare price per unit and see which item is the best deal.',
  },
  {
    id: 'tasks',
    name: 'Tasks',
    path: 'apps/tasks/',
    blurb: 'A to-do list with due dates. Check tasks off; done ones tuck away at the bottom.',
  },
  {
    id: 'about',
    name: 'About',
    path: 'apps/about/',
    blurb: 'Version, copyright and links to TerseSquirrel.com and the source on GitHub.',
  },
];
