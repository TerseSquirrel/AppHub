// Interval Timer: work/break intervals with sets, a prepare countdown and a cooldown.
// Timers and defaults live in the shared AppHub store. Durations are whole seconds.
//
// Timing is deadline-based (each phase ends at a fixed epoch ms), so it does not drift and
// catches up correctly after a throttled background tab.

import * as store from '../_shared/store.js';

const APP = 'interval-timer';
const LIMITS = { sets: [1, 99], duration: [0, 99 * 60 + 59], work: [1, 99 * 60 + 59], lead: [0, 99] };
const FACTORY = { sets: 1, work: 30, rest: 15, prepare: 5, cooldown: 5 };

const $ = (id) => document.getElementById(id);
const list = $('timers');

let timers = [];
let settings = { ...FACTORY };
let saveTimer;
let statusTimer;

// ---------- helpers ----------

const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));
const pad = (n) => String(n).padStart(2, '0');
const mmss = (s) => `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;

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

function totalSeconds(t) {
  return settings.prepare + t.sets * t.work + (t.sets - 1) * t.rest + settings.cooldown;
}

// ---------- storage ----------

function normTimer(t) {
  return {
    id: typeof t.id === 'string' || typeof t.id === 'number' ? String(t.id) : uid(),
    name: typeof t.name === 'string' && t.name.trim() ? t.name.trim() : 'Timer',
    sets: clamp(t.sets ?? FACTORY.sets, LIMITS.sets),
    work: clamp(t.work ?? FACTORY.work, LIMITS.work),
    rest: clamp(t.rest ?? FACTORY.rest, LIMITS.duration),
  };
}

function normSettings(s) {
  s = s && typeof s === 'object' ? s : {};
  return {
    sets: clamp(s.sets ?? FACTORY.sets, LIMITS.sets),
    work: clamp(s.work ?? FACTORY.work, LIMITS.work),
    rest: clamp(s.rest ?? FACTORY.rest, LIMITS.duration),
    prepare: clamp(s.prepare ?? FACTORY.prepare, LIMITS.lead),
    cooldown: clamp(s.cooldown ?? FACTORY.cooldown, LIMITS.lead),
  };
}

async function load() {
  try {
    const [t, s] = await Promise.all([store.get(APP, 'timers'), store.get(APP, 'settings')]);
    settings = normSettings(s);
    if (t === undefined) {
      // First visit: start with one timer, as the original did.
      timers = [newTimer()];
      saveNow();
    } else {
      timers = Array.isArray(t) ? t.filter((x) => x && typeof x === 'object').map(normTimer) : [];
    }
  } catch (e) {
    status('Could not read saved timers: ' + e.message);
  }
}

function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  return store.set(APP, 'timers', timers).catch((e) => status('Could not save: ' + e.message));
}

// Steppers fire many changes while held; batch them.
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 300);
}

addEventListener('pagehide', () => saveTimer && saveNow());

store.subscribe(APP, async () => {
  if (run.active || list.contains(document.activeElement)) return; // don't yank what's being edited
  await load();
  render();
});

function newTimer() {
  return { id: uid(), name: 'Timer', sets: settings.sets, work: settings.work, rest: settings.rest };
}

// ---------- number fields ----------

// Press-and-hold repeat for the − / + buttons: one step on press, then faster steps while held.
function holdRepeat(btn, step) {
  let timer = null;
  let count = 0;
  const stop = () => {
    clearTimeout(timer);
    timer = null;
  };
  const go = () => {
    count++;
    step(count > 15 ? 5 : 1);
    timer = setTimeout(go, count === 1 ? 400 : 90);
  };
  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    count = 0;
    go();
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(ev, stop);
  // Keyboard: Enter/Space produce a click with no pointerdown.
  btn.addEventListener('click', (e) => {
    if (e.detail === 0) step(1);
  });
}

function numInput(value, cls, label, onCommit) {
  const i = el('input', { type: 'number', inputMode: 'numeric', className: cls, value });
  i.setAttribute('aria-label', label);
  i.addEventListener('change', () => onCommit(i.value));
  i.addEventListener('focus', () => i.select());
  return i;
}

// A labelled stepper. kind 'count' edits a plain number; 'duration' edits seconds as mm : ss.
function field(label, kind, get, set, limits) {
  const value = el('div', { className: 'value' });
  const apply = (v) => {
    set(clamp(v, limits));
    draw();
  };
  // Inputs are built once and only their values change, so focus and Tab order survive edits.
  let m;
  let s;
  if (kind === 'count') {
    m = numInput(get(), 'wide', label, (x) => apply(x));
    value.append(m);
  } else {
    m = numInput('', '', `${label} minutes`, (x) => apply(clamp(x, [0, 99]) * 60 + (get() % 60)));
    s = numInput('', '', `${label} seconds`, (x) => apply(Math.floor(get() / 60) * 60 + clamp(x, [0, 59])));
    value.append(m, el('span', { textContent: ':' }), s);
  }
  const draw = () => {
    const v = get();
    if (kind === 'count') {
      m.value = v;
    } else {
      m.value = pad(Math.floor(v / 60));
      s.value = pad(v % 60);
    }
  };
  const minus = el('button', { type: 'button', className: 'step', textContent: '−' });
  const plus = el('button', { type: 'button', className: 'step', textContent: '+' });
  minus.setAttribute('aria-label', `Less ${label.toLowerCase()}`);
  plus.setAttribute('aria-label', `More ${label.toLowerCase()}`);
  holdRepeat(minus, (n) => apply(get() - n));
  holdRepeat(plus, (n) => apply(get() + n));
  draw();
  return el('div', { className: 'field' }, el('span', { className: 'field-label', textContent: label }), el('div', { className: 'stepper' }, minus, value, plus));
}

// ---------- timer cards ----------

function render() {
  list.replaceChildren(...timers.map(card));
  $('empty').hidden = timers.length > 0;
}

function card(t) {
  const name = el('span', { className: 'timer-name', textContent: t.name });
  const head = el('div', { className: 'timer-head' }, name);
  const total = el('span', { className: 'timer-total' });
  const drawTotal = () => total.replaceChildren('Total ', el('b', { textContent: mmss(totalSeconds(t)) }));

  const change = (k) => (v) => {
    t[k] = v;
    drawTotal();
    save();
  };

  const rename = el('button', { type: 'button', className: 'icon edit', textContent: '✎', title: 'Rename' });
  rename.setAttribute('aria-label', `Rename ${t.name}`);
  rename.addEventListener('click', () => {
    const input = el('input', { type: 'text', value: t.name, maxLength: 60 });
    input.setAttribute('aria-label', 'Timer name');
    name.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (commit) => {
      if (done) return;
      done = true;
      if (commit && input.value.trim()) {
        t.name = input.value.trim();
        saveNow();
      }
      render();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
  });

  const del = el('button', { type: 'button', className: 'icon del', textContent: '✕', title: 'Remove' });
  del.setAttribute('aria-label', `Remove ${t.name}`);
  del.addEventListener('click', () => {
    if (!confirm(`Remove the timer "${t.name}"?`)) return;
    timers = timers.filter((o) => o !== t);
    saveNow();
    render();
  });
  head.append(rename, del);

  const start = el('button', { type: 'button', className: 'primary start', textContent: '▶ Start' });
  start.addEventListener('click', () => startRun(t));
  drawTotal();

  const box = el(
    'section',
    { className: 'timer' },
    head,
    field('Sets', 'count', () => t.sets, change('sets'), LIMITS.sets),
    field('Work', 'duration', () => t.work, change('work'), LIMITS.work),
    field('Break', 'duration', () => t.rest, change('rest'), LIMITS.duration),
    el('div', { className: 'timer-foot' }, total, start),
  );
  box.dataset.id = t.id;
  box.setAttribute('aria-label', t.name);
  return box;
}

$('add').addEventListener('click', () => {
  timers.unshift(newTimer()); // newest on top, as the original did
  saveNow();
  render();
  list.querySelector('.timer .edit')?.click();
});

// ---------- defaults dialog ----------

const dialog = $('defaults');
let draft = null;

$('settings').addEventListener('click', () => {
  draft = { ...settings };
  $('defaults-fields').replaceChildren(
    field('Sets', 'count', () => draft.sets, (v) => (draft.sets = v), LIMITS.sets),
    field('Work', 'duration', () => draft.work, (v) => (draft.work = v), LIMITS.work),
    field('Break', 'duration', () => draft.rest, (v) => (draft.rest = v), LIMITS.duration),
    field('Prepare', 'count', () => draft.prepare, (v) => (draft.prepare = v), LIMITS.lead),
    field('Cooldown', 'count', () => draft.cooldown, (v) => (draft.cooldown = v), LIMITS.lead),
  );
  dialog.showModal();
});

dialog.addEventListener('close', async () => {
  if (dialog.returnValue !== 'save' || !draft) return;
  settings = normSettings(draft);
  draft = null;
  await store.set(APP, 'settings', settings).catch((e) => status('Could not save: ' + e.message));
  render(); // totals include prepare and cooldown
  status('Defaults saved.');
});

// ---------- run screen ----------

const run = { active: false, plan: [], idx: 0, endAt: 0, left: 0, paused: false, shown: -1, timer: null, wake: null, closeTimer: null };
let audio = null;
let timeShift = 0; // test hook only: lets a check fast-forward the clock
const now = () => Date.now() + timeShift;

function beep(freq = 800, dur = 0.15, type = 'sine', gain = 0.3) {
  if (!audio) return;
  try {
    const t0 = audio.currentTime;
    const osc = audio.createOscillator();
    const g = audio.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g).connect(audio.destination);
    osc.start(t0);
    osc.stop(t0 + dur);
  } catch {
    // Audio is a nicety; never let it break the timer.
  }
}
const shortBeep = () => beep(800, 0.15, 'sine', 0.3);
const longBeep = () => beep(1200, 0.8, 'square', 0.25);

function buildPlan(t) {
  const plan = [];
  if (settings.prepare > 0) plan.push({ phase: 'prepare', dur: settings.prepare, set: 0 });
  for (let i = 1; i <= t.sets; i++) {
    plan.push({ phase: 'work', dur: t.work, set: i });
    if (i < t.sets && t.rest > 0) plan.push({ phase: 'break', dur: t.rest, set: i });
  }
  if (settings.cooldown > 0) plan.push({ phase: 'cooldown', dur: settings.cooldown, set: t.sets });
  return plan;
}

async function keepAwake() {
  try {
    run.wake = (await navigator.wakeLock?.request('screen')) ?? null;
  } catch {
    run.wake = null; // not supported or not allowed; the timer still works
  }
}

function startRun(t) {
  if (run.active) return;
  saveNow();
  // Create (or wake) the audio context inside the click, so browsers allow sound.
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    audio.resume?.();
  } catch {
    audio = null;
  }
  Object.assign(run, { active: true, timerRef: t, plan: buildPlan(t), idx: 0, paused: false, shown: -1 });
  run.left = run.plan[0].dur * 1000;
  run.endAt = now() + run.left;
  $('run-name').textContent = t.name;
  $('run-pause').textContent = 'Pause';
  $('run-end').hidden = true;
  $('run').hidden = false;
  $('run-pause').focus();
  keepAwake();
  draw();
  run.timer = setInterval(tick, 100);
}

function draw() {
  const box = $('run');
  const step = run.plan[run.idx];
  const secs = Math.max(0, Math.ceil(run.left / 1000));
  box.className = `run ${step.phase}${run.paused ? ' paused' : ''}`;
  $('run-sets').textContent = `${step.set} / ${run.timerRef.sets}`;
  $('run-time').textContent = mmss(secs);
  $('run-phase').textContent = run.paused ? `${step.phase} · paused` : step.phase;
  document.title = `${mmss(secs)} ${step.phase} · Interval Timer`;
}

function tick() {
  if (!run.active || run.paused) return;
  run.left = run.endAt - now();
  // Advance through every phase whose deadline has passed (a background tab can skip several).
  let advanced = false;
  while (run.left <= 0) {
    run.idx++;
    if (run.idx >= run.plan.length) return finish();
    run.endAt += run.plan[run.idx].dur * 1000;
    run.left = run.endAt - now();
    advanced = true;
  }
  const secs = Math.ceil(run.left / 1000);
  if (advanced) {
    longBeep();
  } else if (secs !== run.shown && secs <= 3 && secs < run.plan[run.idx].dur) {
    shortBeep();
  }
  run.shown = secs;
  draw();
}

function finish() {
  clearInterval(run.timer);
  longBeep();
  const box = $('run');
  box.className = 'run done';
  $('run-time').textContent = '00:00';
  $('run-phase').textContent = 'Done';
  $('run-pause').hidden = true;
  run.closeTimer = setTimeout(close, 2000);
}

function close() {
  clearInterval(run.timer);
  clearTimeout(run.closeTimer);
  run.wake?.release?.().catch(() => {});
  Object.assign(run, { active: false, wake: null, timer: null });
  $('run').hidden = true;
  $('run-pause').hidden = false;
  document.title = 'Interval Timer · AppHub';
  list.querySelector(`[data-id="${CSS.escape(run.timerRef.id)}"] .start`)?.focus();
}

$('run-pause').addEventListener('click', () => {
  if (!run.active) return;
  run.paused = !run.paused;
  if (run.paused) {
    run.left = run.endAt - now();
  } else {
    run.endAt = now() + run.left;
  }
  $('run-pause').textContent = run.paused ? 'Resume' : 'Pause';
  $('run-end').hidden = !run.paused;
  draw();
});

$('run-end').addEventListener('click', () => {
  if (confirm('End this timer?')) close();
});

document.addEventListener('keydown', (e) => {
  if (run.active && e.key === 'Escape') close();
});

// The screen lock is dropped when the tab is hidden; take it back on return.
document.addEventListener('visibilitychange', () => {
  if (run.active && document.visibilityState === 'visible') keepAwake();
});

await load();
render();

// Test hook: lets an automated check reach state and fast-forward the clock.
window.__intervalTimer = {
  get timers() { return timers; },
  get settings() { return settings; },
  get run() { return run; },
  advance(ms) { timeShift += ms; tick(); },
  ready: true,
};
