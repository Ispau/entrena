// Medallas y celebración de fin de sesión.

import { esc } from './dom.js';
import { CATEGORY } from '../core/rewards.js';
import { EX_BY_ID } from '../core/exercises.js';

// Medalla tipo disco de competición: anillo del color de su categoría.
export function badgeSvg(a, { size = 64, earned = a.earned } = {}) {
  const c = earned ? CATEGORY[a.cat].color : '#3A404B';
  const ink = earned ? '#0F1115' : '#7B8290';
  const len = String(a.badge).length;
  const fs = len >= 4 ? 17 : len === 3 ? 20 : 25;
  const pct = earned ? 1 : a.pct ?? 0;
  const C = 2 * Math.PI * 29;
  return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" class="badge${earned ? ' earned' : ''}" aria-hidden="true">
    <circle cx="32" cy="32" r="29" fill="none" stroke="${earned ? c : '#2A2F39'}" stroke-width="5"/>
    ${!earned && pct > 0 ? `<circle cx="32" cy="32" r="29" fill="none" stroke="${CATEGORY[a.cat].color}" stroke-opacity=".55" stroke-width="5" stroke-dasharray="${(C * pct).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 32 32)" stroke-linecap="round"/>` : ''}
    <circle cx="32" cy="32" r="22" fill="${earned ? c : '#1E222A'}"/>
    <circle cx="32" cy="32" r="18" fill="none" stroke="${ink}" stroke-opacity=".25" stroke-width="1.5"/>
    <text x="32" y="${32 + fs * 0.35}" text-anchor="middle" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="700" font-size="${fs}" fill="${ink}">${esc(a.badge)}</text>
  </svg>`;
}

const fmtTon = (kg) => (kg >= 1000 ? `${(kg / 1000).toFixed(1).replace('.', ',')} t` : `${Math.round(kg)} kg`);

export function openCelebration(app, { summary, msgs, next, earned, goal, session }) {
  const host = document.getElementById('setmode');
  const who = app.state.profile?.name ? `, ${app.state.profile.name}` : '';
  const headline = earned.length ? `¡Nuevo logro${who}!` : summary.records.length ? `¡Más fuerte que nunca${who}!` : `¡Sesión completada${who}!`;
  host.innerHTML = `<div class="celebrate" role="dialog" aria-modal="true" aria-label="${esc(headline)}">
    <div class="burst" aria-hidden="true">${Array.from({ length: 14 }, (_, k) => `<i style="--a:${(k * 360) / 14}deg;--d:${(k % 3) * 60}ms"></i>`).join('')}</div>
    <div class="cel-body">
      <p class="cel-kicker">${esc(session.dayName)}</p>
      <h1 class="display">${esc(headline)}</h1>
      <div class="cel-stats">
        <div><b class="num" data-count="${summary.minutes}">0</b><span>minutos</span></div>
        <div><b class="num" data-count="${summary.hardSets}">0</b><span>series</span></div>
        <div><b class="num" data-ton="${summary.tonnage}">0</b><span>movidos</span></div>
      </div>
      ${earned.length ? `<div class="cel-earned">${earned.map((a, k) => `<div class="cel-badge" style="--d:${400 + k * 220}ms">${badgeSvg(a, { size: 84, earned: true })}<div><b>${esc(a.title)}</b><span>${esc(a.desc)}</span></div></div>`).join('')}</div>` : ''}
      ${summary.records.length ? `<div class="cel-records">${summary.records.map((r) => `<p><b>Récord:</b> ${esc(EX_BY_ID[r.exerciseId].name)}, ${String(r.value).replace('.', ',')} kg estimados</p>`).join('')}</div>` : ''}
      <div class="cel-msgs">${msgs.filter((m) => !m.text.startsWith('Nuevo e1RM')).map((m) => `<div class="msg ${m.tone}">${esc(m.text)}</div>`).join('')}</div>
      ${goal ? `<div class="cel-goal">${badgeSvg(goal, { size: 46 })}<div><span>${esc(goal.text)}</span><div class="budget"><i style="width:${Math.round(goal.pct * 100)}%"></i></div></div></div>` : ''}
      ${next.length ? `<h3 style="margin-top:20px">La próxima vez</h3>${next.map((n) => `<div class="list-item"><div class="grow"><strong>${esc(n.name)}</strong><span>${esc(n.text)}</span></div></div>`).join('')}` : ''}
    </div>
    <div class="cel-dock"><button class="btn primary big" id="cel-ok">Hecho</button></div>
  </div>`;
  // Contadores que suben hasta el valor real.
  const t0 = performance.now();
  const dur = 900;
  const nums = [...host.querySelectorAll('[data-count],[data-ton]')];
  const step = (now) => {
    const k = Math.min(1, (now - t0) / dur);
    const e = 1 - (1 - k) ** 3;
    for (const n of nums) n.textContent = n.dataset.ton !== undefined ? fmtTon(Number(n.dataset.ton) * e) : String(Math.round(Number(n.dataset.count) * e));
    if (k < 1 && host.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  app.vibrate([40, 60, 40, 60, 120]);
  host.querySelector('#cel-ok').addEventListener('click', () => { host.innerHTML = ''; app.ui.summary = null; app.render(); });
}
