// Arranque de la app: estado, persistencia, navegación, eventos y temporizador.

import { openStore, loadWithFallback } from './data/store.js';
import { equipmentTags } from './core/schema.js';
import { generatePlan } from './core/planner.js';
import { ICON, esc, act, closeSheet, sheetOpen, fmtTime, answerConfirm } from './ui/dom.js';
import { initOnboarding, renderOnboarding, onboardingActions } from './ui/onboarding.js';
import { renderToday, todayActions, tickElapsed } from './ui/today.js';
import { renderProgress, progressActions } from './ui/progress.js';
import { renderPlan, planActions } from './ui/plan.js';
import { renderProfile, profileActions } from './ui/profile.js';
import { attachHero } from './ui/hero.js';

const VIEWS = {
  today: { label: 'Hoy', icon: ICON.today, render: renderToday },
  progress: { label: 'Progreso', icon: ICON.progress, render: renderProgress },
  plan: { label: 'Plan', icon: ICON.plan, render: renderPlan },
  profile: { label: 'Perfil', icon: ICON.profile, render: renderProfile },
};

const app = {
  state: null,
  store: null,
  view: 'today',
  ob: null,
  ui: { draft: {}, extra: {}, banner: [] },
  tags() { return equipmentTags(this.state.profile); },
  async save(...keys) {
    try { for (const k of keys) await this.store.put(k, this.state[k]); }
    catch (e) { console.error('Error al guardar', e); }
  },
  go(view) {
    this.view = view;
    this.ui.profileDraft = null;
    closeSheet();
    this.render();
    window.scrollTo(0, 0);
  },
  replaceState(st) {
    this.state = st;
    this.store.bind?.(st);
    this.ui = { draft: {}, extra: {}, banner: [] };
    if (!st.profile) initOnboarding(this);
    this.view = 'today';
    this.render();
  },
  vibrate(pattern) {
    if (this.state.settings.vibrate) try { navigator.vibrate?.(pattern); } catch { /* sin soporte */ }
  },
  render,
};

// ── Render ──────────────────────────────────────────────────────────
let lastView = null;
function render() {
  const root = document.getElementById('app');
  const nav = document.getElementById('nav');
  const y = window.scrollY;
  if (!app.state.profile || app.ob) {
    if (!app.ob) initOnboarding(app);
    root.innerHTML = renderOnboarding(app);
    nav.innerHTML = '';
    lastView = 'ob';
    return;
  }
  root.innerHTML = VIEWS[app.view].render(app);
  nav.innerHTML = `<div class="nav-inner">${Object.entries(VIEWS).map(([k, v]) =>
    `<button ${act('nav', { v: k })} ${k === app.view ? 'aria-current="page"' : ''}>${v.icon}<span>${esc(v.label)}</span></button>`).join('')}</div>`;
  // Modo foco: durante la sesión se oculta la barra inferior para dar sitio al registro.
  document.body.classList.toggle('focus-mode', app.view === 'today' && !!app.state.active);
  attachHero(root, app.tags());
  if (lastView === app.view) window.scrollTo(0, y);
  lastView = app.view;
  renderTimer();
  updateWakeLock();
}

// ── Eventos ─────────────────────────────────────────────────────────
const actions = {
  nav: ({ v }) => app.go(v),
  'sheet-close': () => closeSheet(),
  'sheet-bg': (_, el, ev) => { if (ev.target === el) closeSheet(); },
  'timer-add': ({ s }) => timer.add(Number(s)),
  'timer-skip': () => timer.stop(),
  'confirm-yes': () => answerConfirm(true),
  'confirm-no': () => answerConfirm(false),
};

function bindActions() {
  Object.assign(actions, onboardingActions(app), todayActions(app), progressActions(app), planActions(app), profileActions(app));
  document.addEventListener('click', async (ev) => {
    unlockAudio();
    const el = ev.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const fn = actions[el.dataset.act];
    if (!fn) return;
    if (el.dataset.act !== 'sheet-bg') ev.preventDefault();
    try { await fn({ ...el.dataset }, el, ev); }
    catch (e) { console.error(e); }
  });
  document.addEventListener('input', (ev) => {
    const name = ev.target.dataset?.input;
    if (name && actions[name]) actions[name]({ ...ev.target.dataset }, ev.target);
  });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.id === 'ob-name') ev.target.blur(); });
  document.addEventListener('change', (ev) => {
    const el = ev.target;
    if (el.id === 'import-file') return actions['import-file']({}, el);
    const name = el.dataset?.change;
    if (name && actions[name]) actions[name]({ ...el.dataset }, el);
  });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && sheetOpen()) closeSheet(); });
  // Tooltips de gráficas (puntero y toque).
  const tip = document.getElementById('tip');
  const showTip = (ev) => {
    const t = ev.target.closest?.('[data-tip]');
    if (!t) { tip.hidden = true; return; }
    tip.textContent = t.dataset.tip;
    tip.hidden = false;
    tip.style.left = `${ev.clientX}px`;
    tip.style.top = `${ev.clientY}px`;
  };
  document.addEventListener('pointermove', showTip);
  document.addEventListener('pointerdown', showTip);
  document.addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
}

// ── Temporizador de descanso ────────────────────────────────────────
// Se basa en la hora de fin (no en contar ticks): sigue siendo exacto si la
// pantalla se bloquea o el navegador congela la pestaña.
const timer = {
  get t() { return app.state.active?.timer ?? null; },
  start(seconds, label, spoken, kind = 'rest') {
    if (!app.state.active) return;
    app.state.active.timer = { endAt: Date.now() + seconds * 1000, total: seconds, label, spoken, kind, fired: false };
    app.save('active');
    renderTimer();
  },
  add(s) {
    const t = this.t; if (!t) return;
    t.endAt = Math.max(Date.now() + 5000, t.endAt + s * 1000); t.total += s; t.fired = false;
    app.save('active'); renderTimer();
  },
  stop() {
    if (app.state.active) { app.state.active.timer = null; app.save('active'); }
    renderTimer();
  },
};
app.timer = timer;

function renderTimer() {
  const host = document.getElementById('timer');
  const t = timer.t;
  if (!t || app.view !== 'today' || app.ob) { host.innerHTML = ''; host.className = 'timer'; host.dataset.key = ''; return; }
  const left = (t.endAt - Date.now()) / 1000;
  if (left < -8) { timer.stop(); if (document.getElementById('rest-panel')) app.render(); return; }
  const done = left <= 0;
  // En modo foco el descanso se muestra integrado: solo se actualizan sus números.
  const panel = document.getElementById('rest-panel');
  if (panel) {
    host.innerHTML = ''; host.dataset.key = '';
    if (done !== panel.classList.contains('finished')) { app.render(); }
    else {
      const C = 2 * Math.PI * 92;
      const pct = Math.max(0, Math.min(1, 1 - left / t.total));
      panel.querySelector('#rest-time').textContent = done ? '¡Ya!' : fmtTime(left);
      panel.querySelector('#rest-prog').setAttribute('stroke-dashoffset', (C * (1 - pct)).toFixed(1));
    }
    fireDone(t, done);
    return;
  }
  host.className = `timer${done ? ' finished' : ''}`;
  const pct = Math.max(0, Math.min(100, (1 - left / t.total) * 100));
  const key = `${done}|${t.endAt}|${t.label}`;
  if (host.dataset.key === key) {
    // Solo se actualizan los números: los botones no se recrean (un toque nunca se pierde).
    host.querySelector('.time').textContent = done ? '¡Ya!' : fmtTime(left);
    host.querySelector('.bar').style.width = `${pct}%`;
  } else {
    host.dataset.key = key;
    host.innerHTML = `<div class="timer-inner" role="timer" aria-live="off">
    <span class="time num">${done ? '¡Ya!' : fmtTime(left)}</span>
    <span class="lbl">${done ? '<b>Descanso terminado.</b> ' : ''}${esc(t.label ?? '')}</span>
    ${done ? '' : `<button ${act('timer-add', { s: -15 })} aria-label="Quitar 15 segundos">−15</button><button ${act('timer-add', { s: 30 })} aria-label="Añadir 30 segundos">+30</button>`}
    <button ${act('timer-skip')} aria-label="Cerrar temporizador">${done ? 'OK' : 'Saltar'}</button>
    <span class="bar" style="width:${pct}%"></span></div>`;
  }
  fireDone(t, done);
}

function fireDone(t, done) {
  if (!done || t.fired) return;
  t.fired = true;
  app.vibrate([220, 120, 220]);
  if (app.state.settings.sound) beep();
}

let audio = null;
function unlockAudio() {
  if (audio || !app.state?.settings.sound) return;
  try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; }
}
function beep() {
  if (!audio) return;
  try {
    const now = audio.currentTime;
    for (const [i, f] of [[0, 880], [0.22, 1175]]) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, now + i);
      g.gain.exponentialRampToValueAtTime(0.18, now + i + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i + 0.18);
      o.connect(g).connect(audio.destination);
      o.start(now + i); o.stop(now + i + 0.2);
    }
  } catch { /* sin audio */ }
}

// Mantiene la pantalla encendida durante la sesión (si el navegador lo permite).
let wakeLock = null;
async function updateWakeLock() {
  const want = !!app.state.active && document.visibilityState === 'visible';
  try {
    if (want && !wakeLock && navigator.wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener?.('release', () => { wakeLock = null; });
    } else if (!want && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}

// ── Arranque ────────────────────────────────────────────────────────
async function boot() {
  const res = await loadWithFallback(await openStore());
  app.store = res.store;
  const st = res.state;
  app.state = st;
  app.store.bind?.(st);
  if (!st.profile) initOnboarding(app);
  if (st.profile && !st.plan) { st.plan = generatePlan(st.profile); await app.save('plan'); }
  bindActions();
  render();
  setInterval(() => { renderTimer(); tickElapsed(app); }, 250);
  document.addEventListener('visibilitychange', () => { updateWakeLock(); renderTimer(); });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* sin SW: la app sigue funcionando */ });
  }
}

// Cualquier error inesperado se muestra en pantalla en vez de dejarla en blanco.
window.addEventListener('error', (e) => showFatal(e.message));
window.addEventListener('unhandledrejection', (e) => { if (!app.state) showFatal(e.reason?.message ?? String(e.reason)); });
function showFatal(text) {
  const root = document.getElementById('app');
  if (root && !app.state) root.innerHTML = `<div class="card" style="margin-top:20px"><b>La app no pudo arrancar</b><p class="small muted">${esc(text)}</p></div>`;
}

boot().catch((e) => {
  console.error(e);
  document.getElementById('app').innerHTML = `<div class="card" style="margin-top:20px">No se pudo iniciar la app: ${esc(e.message)}</div>`;
});
