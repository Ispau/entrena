// Utilidades mínimas de interfaz: plantillas seguras, iconos, hojas y avisos.

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Atributos de datos para botones de acción: act('swap', { i: 2 })
export const act = (name, data = {}) =>
  `data-act="${esc(name)}"${Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}`;

export const pressed = (b) => `aria-pressed="${b ? 'true' : 'false'}"`;

const I = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
export const ICON = {
  today: I('<path d="M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11"/>'),
  progress: I('<path d="M3 20h18"/><path d="M5 16l4-5 4 3 6-8"/>'),
  plan: I('<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>'),
  profile: I('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
  play: I('<path d="M8 5l11 7-11 7z"/>'),
  info: I('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
  pain: I('<path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17h.01"/>'),
  swap: I('<path d="M7 4l-4 4 4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>'),
  skip: I('<path d="M5 5l9 7-9 7zM18 5v14"/>'),
  x: I('<path d="M6 6l12 12M18 6L6 18"/>'),
  check: I('<path d="M4 12l5 5L20 6"/>'),
  up: I('<path d="M6 15l6-6 6 6"/>'),
  down: I('<path d="M6 9l6 6 6-6"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
  camera: I('<path d="M3 8h3l2-3h8l2 3h3v12H3z"/><circle cx="12" cy="13" r="4"/>'),
};

let sheetCleanup = null;

export function openSheet(html, { onMount, onClose } = {}) {
  closeSheet();
  const host = document.getElementById('sheet');
  host.innerHTML = `<div class="sheet-wrap" data-act="sheet-bg"><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div></div>`;
  const cleanup = onMount?.(host.querySelector('.sheet'));
  sheetCleanup = () => { cleanup?.(); onClose?.(); };
  host.querySelector('.sheet button, .sheet [tabindex]')?.focus({ preventScroll: true });
}

export function closeSheet() {
  const host = document.getElementById('sheet');
  if (!host) return;
  const fn = sheetCleanup;
  sheetCleanup = null;
  host.innerHTML = '';
  fn?.();
}

export const sheetOpen = () => !!document.querySelector('#sheet .sheet');

let toastTimer = 0;
export function toast(text, tone = 'ok', ms = 3800) {
  const host = document.getElementById('toast');
  host.innerHTML = `<div class="toast ${tone}" role="status">${esc(text)}</div>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { host.innerHTML = ''; }, ms);
}

export function msg(m) {
  if (!m) return '';
  return `<div class="msg ${m.tone ?? 'info'}">${m.title ? `<b>${esc(m.title)}</b>` : ''}${esc(m.body ?? m.text)}</div>`;
}

export const fmtTime = (s) => {
  s = Math.max(0, Math.round(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const fmtDate = (t) => new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

// Confirmación dentro de la app (los diálogos nativos no funcionan en todos los visores).
let confirmResolve = null;
export function askConfirm(text, { ok = 'Sí, continuar', danger = false } = {}) {
  return new Promise((resolve) => {
    confirmResolve = resolve;
    openSheet(`<h2>¿Seguro?</h2><p>${esc(text)}</p>
      <div class="grid2" style="margin-top:14px"><button class="btn ghost" data-act="confirm-no">Cancelar</button>
      <button class="btn ${danger ? 'danger' : 'primary'}" data-act="confirm-yes">${esc(ok)}</button></div>`,
      { onClose: () => { if (confirmResolve) { const r = confirmResolve; confirmResolve = null; r(false); } } });
  });
}
export function answerConfirm(yes) {
  const r = confirmResolve;
  confirmResolve = null;
  closeSheet();
  r?.(yes);
}
