// Vista "Progreso": análisis semanal, adherencia, e1RM y volumen por patrón.

import { esc, msg, fmtDate } from './dom.js';
import { EX_BY_ID, PATTERNS } from '../core/exercises.js';
import { weeklyReport, fmtKg } from '../core/coach.js';
import { achievements } from '../core/rewards.js';
import { badgeSvg } from './celebrate.js';
import { adherence, e1rmSeries, trackedExercises, hardSetsByPattern, weekStart, volumeLandmarks, recentRecords, tonnageSeries } from '../core/stats.js';

const W = 340;

function lineChart(points, unit) {
  if (points.length < 2) return '<p class="muted small">Necesitas al menos dos sesiones de este ejercicio para ver la tendencia.</p>';
  const H = 170, padL = 36, padR = 12, padT = 14, padB = 24;
  const vs = points.map((p) => p.v);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  const span = Math.max(hi - lo, hi * 0.06, 2);
  lo = Math.floor((lo - span * 0.15) / 2.5) * 2.5; hi = Math.ceil((hi + span * 0.15) / 2.5) * 2.5;
  const x = (i) => padL + (i * (W - padL - padR)) / (points.length - 1);
  const y = (v) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  const ticks = [lo, (lo + hi) / 2, hi];
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Evolución del e1RM">
    ${ticks.map((t) => `<line class="grid" x1="${padL}" x2="${W - padR}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${padL - 6}" y="${y(t) + 4}" text-anchor="end">${fmtKg(Math.round(t))}</text>`).join('')}
    <text class="axis" x="${padL}" y="${H - 6}">${fmtDate(points[0].t)}</text>
    <text class="axis" x="${W - padR}" y="${H - 6}" text-anchor="end">${fmtDate(last.t)}</text>
    <path class="ln" d="${path}"/>
    ${points.map((p, i) => `<circle class="pt" cx="${x(i)}" cy="${y(p.v)}" r="4"/><rect class="hit" x="${x(i) - 14}" y="${padT}" width="28" height="${H - padT - padB}" data-tip="${esc(`${fmtDate(p.t)} · ${fmtKg(p.v)} ${unit}`)}"/>`).join('')}
    <text class="lbl" x="${Math.min(x(points.length - 1), W - padR) - 4}" y="${y(last.v) - 10}" text-anchor="end">${fmtKg(last.v)} ${unit}</text>
  </svg>`;
}

function adherenceChart(rows) {
  const H = 120, padB = 20, padT = 10;
  const max = Math.max(...rows.map((r) => Math.max(r.done, r.target)), 1);
  const bw = (W - 20) / rows.length;
  const y = (v) => padT + (1 - v / max) * (H - padT - padB);
  const target = rows[0]?.target ?? 0;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Sesiones por semana">
    <line class="target" x1="10" x2="${W - 10}" y1="${y(target)}" y2="${y(target)}"/>
    ${rows.map((r, i) => {
      const h = Math.max(r.done ? 4 : 0, (H - padT - padB) - (y(r.done) - padT));
      const bx = 10 + i * bw + bw * 0.22;
      return `<rect class="bar ${r.done >= r.target ? '' : 'dim'}" x="${bx}" y="${H - padB - h}" width="${bw * 0.56}" height="${h}" rx="4"/>
        <rect class="hit" x="${10 + i * bw}" y="0" width="${bw}" height="${H}" data-tip="${esc(`Semana del ${fmtDate(r.weekStart)}: ${r.done} de ${r.target}`)}"/>
        <text class="axis" x="${bx + bw * 0.28}" y="${H - 5}" text-anchor="middle">${r.current ? 'Esta' : fmtDate(r.weekStart).split(' ')[0]}</text>`;
    }).join('')}
    <text class="axis" x="${W - 10}" y="${y(target) - 4}" text-anchor="end">objetivo ${target}</text>
  </svg>`;
}

export function renderProgress(app) {
  const st = app.state;
  const bw = st.profile.bodyweight;
  const target = st.profile.days;
  const adh = adherence(st.sessions, target, 8);
  const tracked = trackedExercises(st.sessions);
  const sel = tracked.includes(app.ui.progEx) ? app.ui.progEx : tracked[0];
  const series = sel ? e1rmSeries(st.sessions, sel, bw) : [];
  const ws = weekStart(Date.now());
  const vol = hardSetsByPattern(st.sessions, ws);
  const { low, high } = volumeLandmarks(st.profile.goal);
  const maxVol = Math.max(high + 6, ...Object.values(vol));
  const report = weeklyReport(st);
  const records = recentRecords(st.sessions, 5);
  const ton = tonnageSeries(st.sessions, bw, 8);
  const totalWeek = adh.rows[adh.rows.length - 1].done;

  return `
    <div class="topbar"><div><h1>Progreso</h1><div class="sub">${st.sessions.length === 1 ? '1 sesión registrada' : `${st.sessions.length} sesiones registradas`}</div></div></div>
    <div class="stat-row">
      <div class="stat"><b class="num">${totalWeek}/${target}</b><span>esta semana</span></div>
      <div class="stat"><b class="num">${adh.streak}</b><span>semanas completas seguidas</span></div>
      <div class="stat"><b class="num">${records.length}</b><span>récords recientes</span></div>
    </div>

    <h2>Logros</h2>
    ${(() => { const list = achievements(st.sessions, target); const got = list.filter((a) => a.earned).length; return `<p class="muted small" style="margin-top:-4px">${got} de ${list.length} conseguidos. Cada uno premia algo que de verdad te hace progresar.</p>
      <div class="badges">${list.map((a) => `<div class="badge-cell${a.earned ? ' on' : ''}" title="${esc(a.desc)}">${badgeSvg(a, { size: 58 })}<b>${esc(a.title)}</b><span>${a.earned ? 'Conseguido' : esc(a.desc)}</span></div>`).join('')}</div>`; })()}

    <h2>Análisis de la semana</h2>
    <div class="card">${report.map(msg).join('')}<p class="small muted" style="margin:10px 0 0">Análisis calculado en tu móvil, también sin conexión.</p></div>

    <h2>${app.state.settings.mode === 'simple' ? 'Tu fuerza' : 'Fuerza estimada (e1RM)'}</h2>
    <div class="card">
      ${tracked.length ? `<select class="sel" data-change="prog-ex" aria-label="Ejercicio">${tracked.map((id) => `<option value="${id}" ${id === sel ? 'selected' : ''}>${esc(EX_BY_ID[id].name)}</option>`).join('')}</select>
      <div style="margin-top:12px">${lineChart(series, 'kg')}</div>
      <p class="small muted" style="margin:8px 0 0">${app.state.settings.mode === 'simple' ? 'Estimación de lo máximo que podrías levantar una vez, calculada sin necesidad de probarlo.' : 'e1RM = carga × (1 + (reps + RIR) / 30).'} ${app.state.settings.mode === 'simple' ? '' : 'Mejora aunque no levantes más peso: 8 → 10 repeticiones con la misma carga también cuenta.'}</p>
      ${series.length ? `<details><summary>Ver como tabla</summary><table class="data"><tr><th>Fecha</th><th>e1RM</th></tr>${series.slice().reverse().map((p) => `<tr><td>${fmtDate(p.t)}</td><td class="num">${fmtKg(p.v)} kg</td></tr>`).join('')}</table></details>` : ''}`
      : '<p class="muted">Completa tu primera sesión para empezar a ver tu fuerza estimada.</p>'}
    </div>

    ${app.state.settings.mode === 'simple' ? '' : `<h2>Volumen por patrón · esta semana</h2>
    <div class="card">
      <p class="small muted" style="margin:0 0 6px">Series duras (RIR ≤ 4). La franja clara marca el rango orientativo para tu objetivo: ${low}-${high}.</p>
      ${Object.keys(PATTERNS).map((p) => `<div class="vol-row"><span>${esc(PATTERNS[p].short)}</span>
        <div class="vol-track"><span class="band" style="left:${(low / maxVol) * 100}%;width:${((high - low) / maxVol) * 100}%"></span><i style="width:${(vol[p] / maxVol) * 100}%"></i></div>
        <span class="num" style="text-align:right">${vol[p]}</span></div>`).join('')}
    </div>`}

    <h2>Adherencia</h2>
    <div class="card">${adherenceChart(adh.rows)}</div>

    ${records.length ? `<h2>Récords recientes</h2><div class="card">${records.map((r) => `<div class="list-item"><div class="grow"><strong>${esc(EX_BY_ID[r.exerciseId].name)}</strong><span>${fmtDate(r.t)} · antes ${fmtKg(r.prev)} kg</span></div><b class="num">${fmtKg(r.value)} kg</b></div>`).join('')}</div>` : ''}

    ${ton.length ? `<h2>Tonelaje por sesión</h2><div class="card"><table class="data"><tr><th>Fecha</th><th>Sesión</th><th style="text-align:right">kg</th></tr>
      ${st.sessions.slice(-8).reverse().map((s) => `<tr><td>${fmtDate(s.startedAt)}</td><td>${esc(s.dayName)}</td><td class="num" style="text-align:right">${(s.summary?.tonnage ?? 0).toLocaleString('es-ES')}</td></tr>`).join('')}</table></div>` : ''}`;
}

export function progressActions(app) {
  return { 'prog-ex': (_, el) => { app.ui.progEx = el.value; app.render(); } };
}
