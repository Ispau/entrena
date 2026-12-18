// Vista "Hoy": plan listo, previa de la sesión, readiness y entrenamiento activo.

import { esc, act, pressed, ICON, openSheet, closeSheet, toast, msg, fmtTime, askConfirm } from './dom.js';
import { EX_BY_ID, PATTERNS, MOBILITY, EXERCISES } from '../core/exercises.js';
import { uid } from '../core/schema.js';
import {
  prescribe, readinessScore, workingSets, isTimed, hasLoad, alternativesFor, likelyZones, painZone,
  detectRecord, bigJump, setE1rm, deloadSuggestion, warmupPlan, roundLoad, isAvailable, loadableWith,
} from '../core/engine.js';
import { estimateMinutes, adaptations, scheme, dayProposals } from '../core/planner.js';
import { buildSession, nextSetDefaults, nextCursor, restAfterSet, finishSession, blockComplete } from '../core/session.js';
import {
  targetLabel, exerciseNote, setNote, readinessMessage, brakeMessage, bigJumpMessage, failureMessage,
  painMessage, recordMessage, closingMessages, greeting, fmtKg, careMessage,
} from '../core/coach.js';
import { guideSheet } from './sheets.js';
import { zoneChips } from './zonepick.js';
import { ZONES, RED_FLAGS, ZONE_TIPS, ZONE_MOBILITY, sensitiveZones, loadZones, zoneName, zoneNameLower } from '../core/zones.js';
import { generatePlan } from '../core/planner.js';
import { openFormCheck, formKindForExercise } from './camera.js';
import { openSetMode } from './setmode.js';
import { openCelebration } from './celebrate.js';
import { newlyEarned, nextGoal, cheerFor } from '../core/rewards.js';
import { adherence } from '../core/stats.js';

const kgLabel = (ex, kg) => (!hasLoad(ex) ? '' : !kg ? (ex.load === 'bw' ? 'Peso corporal' : 'Sin carga') : ex.load === 'bw' ? `+${fmtKg(kg)} kg` : `${fmtKg(kg)} kg`);
const repsUnit = (ex) => (isTimed(ex) ? 's' : 'reps');
const isSimple = (app) => app.state.settings.mode === 'simple';
// En modo sencillo el objetivo se lee en lenguaje normal, sin RIR.
const tLabel = (app, t, ex) => {
  if (!isSimple(app)) return targetLabel(t, ex);
  const range = t.repMin === t.repMax ? `${t.repMin}` : `${t.repMin}-${t.repMax}`;
  return `${t.sets} series de ${range} ${isTimed(ex) ? 'segundos' : 'repeticiones'}`;
};
// Sensación en modo sencillo → RIR equivalente.
const FEEL = [[4, 'Fácil', 'me sobraban muchas'], [2, 'Bien', 'quedaban 2 o 3'], [0, 'Al límite', 'no podía más']];
const feelOf = (rir) => (rir >= 3 ? 4 : rir >= 2 ? 2 : 0);

// ── Render ──────────────────────────────────────────────────────────
export function renderToday(app) {
  const st = app.state;
  if (app.ui.planReady) return renderPlanReady(app);
  if (!st.active) return renderPreview(app);
  return renderActive(app);
}

function renderPlanReady(app) {
  const { profile, plan } = app.state;
  const first = plan.days[0];
  return `
    <section class="today-hero">
      <div class="hero-stage" data-hero="${esc(first.slots[0]?.exerciseId ?? '')}"></div>
      <div class="hero-text"><p class="date">${esc(profile.name ? `${profile.name}, tu plan está listo` : 'Tu plan está listo')}</p><h1 class="display">${plan.days.length} días de fuerza</h1>
        <p class="meta">${esc(plan.days.map((d) => d.name).join(', '))}</p></div>
    </section>
    <div class="section">
      <div class="coach"><div class="dot">E</div><div><b>Así lo he adaptado a ti</b></div></div>
      <ul style="margin:12px 0 0;padding-left:22px" class="stack">${adaptations(profile).map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
    </div>
    <div class="section">
      ${plan.days.map((d) => `<div class="ex-row" style="grid-template-columns:minmax(0,1fr) auto"><div><strong>${esc(d.name)}</strong><span class="t">${esc(d.slots.map((x) => EX_BY_ID[x.exerciseId].name).join(', '))}</span></div><span class="load">${estimateMinutes(d)}′</span></div>`).join('')}
    </div>
    <div class="cta-dock"><button class="btn primary big" ${act('plan-ready-ok')}>Ver mi primera sesión</button></div>`;
}

function renderPreview(app) {
  const st = app.state;
  const plan = st.plan;
  const di = app.ui.pickDay ?? plan.nextDay ?? 0;
  const props = dayProposals(plan, di, st.profile);
  const pi = Math.min(app.ui.proposal ?? 0, props.length - 1);
  const prop = props[pi];
  const day = prop.day;
  const deload = deloadSuggestion(st.sessions, plan, st.profile.bodyweight);
  const today = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  const items = day.slots.map((slot, j) => {
    const ex = EX_BY_ID[slot.exerciseId];
    const p = prescribe(slot, st.sessions, { tags: app.tags() });
    const load = p.reason === 'calibracion' ? '' : kgLabel(ex, p.kg);
    return `<button class="ex-row" ${act('guide', { id: ex.id })}>
      <span class="n">${j + 1}</span>
      <span><strong>${esc(ex.name)}${slot.ss ? `<span class="ss-tag">superserie</span>` : ''}</strong><span class="t">${esc(tLabel(app, slot, ex))}</span></span>
      <span class="load">${esc(load.replace(' kg', '')) || '<span class="chev">›</span>'}${load.endsWith(' kg') ? '<small style="font:500 13px var(--body);color:var(--tx2)"> kg</small>' : ''}</span></button>`;
  }).join('');
  return `
    <section class="today-hero">
      <div class="hero-stage" data-hero="${esc(day.slots[0]?.exerciseId ?? '')}"></div>
      <div class="hero-text"><p class="date">${esc(cap(today))}</p><h1 class="display">${esc(plan.days[di].name)}</h1>
        <p class="meta">${day.slots.length} ejercicios, unos ${estimateMinutes(day)} minutos</p></div>
    </section>
    <div class="proposal" aria-live="polite">
      <div class="pdots" aria-label="Propuesta ${pi + 1} de ${props.length}">${props.map((_, k) => `<i class="${k === pi ? 'on' : ''}"></i>`).join('')}</div>
      <div class="ptext"><b>${esc(prop.title)}</b><span>${esc(prop.why)}</span></div>
      <button class="btn sm" ${act('next-proposal', { n: props.length })}>${ICON.swap} Otra propuesta</button>
    </div>
    <div class="day-tabs" role="group" aria-label="Elegir sesión">${plan.days.map((d, i) => `<button ${pressed(i === di)} ${act('pick-day', { i })}>${esc(d.name)}</button>`).join('')}</div>
    ${motivation(app)}
    <div class="section" style="margin-top:14px">
      <div class="coach"><div class="dot">E</div><div>${st.profile.name ? `<b>Hola, ${esc(st.profile.name)}.</b> ` : ''}${esc(greeting(st))}</div></div>
      ${deload ? `<div class="msg warn" style="margin-top:14px"><b>Te toca descargar</b>Llevas varias semanas apretando. Al empezar podrás activar la semana de descarga.</div>` : ''}
    </div>
    <div class="ex-list section">${items}</div>
    <p class="small muted">Toca un ejercicio para verlo en 3D y saber cómo se hace.</p>
    <div class="cta-dock"><button class="btn primary big" ${act('start-open', { i: di, p: pi })}>Empezar ${esc(pi === 0 ? plan.days[di].name : prop.title.toLowerCase() === 'exprés' ? 'versión exprés' : 'variante')}</button></div>`;
}

const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// Franja de motivación: semana en curso, racha y siguiente logro.
function motivation(app) {
  const st = app.state;
  const target = st.profile.days;
  const { rows, streak } = adherence(st.sessions, target, 12);
  const done = rows[rows.length - 1].done;
  const goal = nextGoal(st.sessions, target);
  const line = done >= target ? `Semana cumplida: ${done} de ${target}. Lo que hagas ahora es extra.`
    : done === 0 ? (streak ? `Llevas ${streak} ${streak === 1 ? 'semana completa' : 'semanas completas'}. Empieza esta con fuerza.` : 'Primera sesión de la semana: la más importante.')
    : `${done} de ${target} esta semana. ${target - done === 1 ? 'Una más y la cierras.' : `Te quedan ${target - done}.`}`;
  return `<div class="motiv">
    <div class="week" aria-label="${done} de ${target} sesiones esta semana">${Array.from({ length: target }, (_, k) => `<i class="${k < done ? 'on' : ''}"></i>`).join('')}</div>
    <p>${esc(line)}${streak >= 2 ? ` <b>Racha: ${streak} semanas.</b>` : ''}</p>
    ${goal ? `<p class="goal">${esc(goal.text)}</p>` : ''}
  </div>`;
}

function draftFor(app, b) {
  const d = app.ui.draft[b.uid];
  if (d) return d;
  const v = nextSetDefaults(b);
  app.ui.draft[b.uid] = v;
  return v;
}

// Sesión en modo foco: un ejercicio a la vez.
function renderActive(app) {
  const s = app.state.active;
  let i = app.ui.open ?? s.cursor;
  if (i == null || i < 0 || i >= s.blocks.length) i = Math.max(0, s.cursor);
  const b = s.blocks[i];
  const ex = EX_BY_ID[b.exerciseId];
  const elapsed = Math.floor((Date.now() - s.startedAt) / 1000);
  const allDone = s.blocks.every((x) => blockComplete(x));
  const strip = s.blocks.map((x, j) => {
    const cls = [x.status === 'blocked' ? 'blocked' : blockComplete(x) ? 'done' : '', j === i ? 'current' : ''].join(' ');
    return `<button class="${cls}" ${act('ex-open', { i: j })} aria-label="Ejercicio ${j + 1}: ${esc(EX_BY_ID[x.exerciseId].name)}"><i></i></button>`;
  }).join('');
  return `
    <div class="sess-top">
      <div><div class="day">${esc(s.dayName)}${s.deload ? ' · descarga' : ''}</div><div class="time"><span id="elapsed" class="num">${fmtTime(elapsed)}</span></div></div>
      <div class="row" style="gap:4px"><button class="btn text" ${act('list-open')}>Ver todos</button><button class="btn sm ghost" ${act('finish')}>Terminar</button></div>
    </div>
    <div class="strip">${strip}</div>
    ${app.ui.banner?.length ? `<div class="section" style="margin-top:12px;padding-top:14px">${app.ui.banner.map(msg).join('')}<button class="btn sm ghost wide" style="margin-top:12px" ${act('banner-ok')}>Entendido</button></div>` : ''}
    ${allDone ? renderAllDone(app) : renderFocus(app, b, i, ex)}`;
}

function renderAllDone(app) {
  const s = app.state.active;
  const sets = s.blocks.reduce((a, x) => a + workingSets(x).length, 0);
  return `<div style="text-align:center;padding:40px 0 10px">
      <h1 class="display">Sesión completa</h1>
      <p class="muted" style="margin-top:10px">${sets} series registradas. Guárdala para que ajuste la próxima.</p></div>
    <div class="cta-dock"><button class="btn primary big" ${act('finish')}>Guardar sesión</button></div>
    <button class="btn ghost wide sm" style="margin-top:10px" ${act('discard')}>Descartar sesión</button>`;
}

function renderFocus(app, b, i, ex) {
  const st = app.state;
  const s = st.active;
  const ws = workingSets(b);
  const complete = blockComplete(b);
  const t = s.timer;
  const resting = t && t.kind !== 'warm' && !app.ui.restDismissed && (t.endAt - Date.now()) > -8000 && i === s.cursor;
  const notes = exerciseNote(b, st);
  const sn = complete ? null : setNote(b, ws.length);
  const dots = Array.from({ length: Math.max(b.target.sets, ws.length) }, (_, k) => `<i class="${k < ws.length ? 'on' : k === ws.length && !complete ? 'next' : ''}"></i>`).join('');
  const warmDone = b.sets.filter((x) => x.warmup).length;
  const warm = !ws.length && b.warmupPlan?.length && b.status === 'pending' && !resting
    ? `<div class="field-label"><span>Series de aproximación</span><span>toca al hacerlas</span></div><div class="warmups">${b.warmupPlan.map((w, j) => `<button ${pressed(j < warmDone)} ${act('warm', { i, j })}>${fmtKg(w.kg)} kg × ${w.reps}</button>`).join('')}</div>` : '';
  const list = b.sets.length ? `<div class="setlist">${b.sets.map((x, j) => {
    const e1 = setE1rm(ex, x, st.profile.bodyweight);
    const n = x.warmup ? 'A' : b.sets.slice(0, j + 1).filter((y) => !y.warmup).length;
    return `<div class="setrow ${x.warmup ? 'warm' : ''}"><span class="n">${n}</span>
      <span class="v num">${hasLoad(ex) ? `${esc(kgLabel(ex, x.kg))} × ` : ''}${x.reps}${isTimed(ex) ? ' s' : ''}${!isTimed(ex) && !x.warmup ? (isSimple(app) ? ` · ${FEEL.find(([r]) => r === feelOf(x.rir))[1]}` : ` · RIR ${x.rir >= 4 ? '4+' : x.rir}`) : ''}</span>
      ${x.dur && !isTimed(ex) ? `<span class="e num">${fmtTime(x.dur)}</span>` : ''}${e1 && !isSimple(app) ? `<span class="e num">e1RM ${fmtKg(e1)}</span>` : ''}
      <button ${act('del-set', { i, j })} aria-label="Borrar serie">${ICON.x}</button></div>`;
  }).join('')}</div>` : '';

  let main;
  if (b.status === 'blocked') {
    main = `<div class="msg warn"><b>Bloqueado por seguridad</b>Hoy no seguimos con este ejercicio.${b.pain ? ` Molestia registrada: ${b.pain}/10.` : ''}</div>`;
  } else if (resting) {
    main = restPanel(app, t);
  } else if (complete && !app.ui.extra[b.uid]) {
    main = `<div class="row" style="gap:10px;margin:6px 0"><span class="tag ok">Ejercicio completado</span><button class="btn sm ghost" ${act('extra', { i })}>${ICON.plus} Otra serie</button></div>`;
  } else {
    main = editor(app, b, i, ex);
  }
  const prev = i > 0, next = i < s.blocks.length - 1;
  return `
    <div class="focus-hero" data-hero="${esc(ex.id)}" data-compact="1"></div>
    <div class="focus-head">
      <div class="pos">Ejercicio ${i + 1} de ${s.blocks.length}${b.ss ? ' · superserie' : ''}</div>
      <h1>${esc(ex.name)}</h1>
      <div class="target">${esc(tLabel(app, b.target, ex))}${hasLoad(ex) && b.prescription?.reason !== 'calibracion' ? ` con ${esc(kgLabel(ex, b.target.kg))}` : ''}</div>
    </div>
    ${!resting && (notes[0] || sn) ? `<button class="coach-line" ${act('notes-open', { i })}><span class="dot">E</span><span>${esc(notes[0] ?? sn)}</span></button>` : ''}
    <div class="set-dots">${dots}<span>${ws.length} de ${b.target.sets} series</span></div>
    ${main}${warm}${list}
    <div class="tools">
      <button ${act('guide', { id: ex.id })}>${ICON.info}Cómo se hace</button>
      <button class="pain" ${act('pain-open', { i })}>${ICON.pain}Molestia</button>
      <button ${act('swap-open', { i })}>${ICON.swap}Cambiar</button>
      <button ${act('skip', { i })}>${ICON.skip}Saltar</button>
    </div>
    <div class="pager">
      <button class="btn ghost sm" ${prev ? '' : 'disabled'} ${act('ex-open', { i: i - 1 })}>‹ Anterior</button>
      <button class="btn ghost sm" ${next ? '' : 'disabled'} ${act('ex-open', { i: i + 1 })}>Siguiente ›</button>
    </div>`;
}

// Panel de descanso integrado: ocupa el sitio del registro mientras descansas.
function restPanel(app, t) {
  const left = Math.max(0, (t.endAt - Date.now()) / 1000);
  const done = left <= 0;
  const C = 2 * Math.PI * 92;
  const pct = Math.max(0, Math.min(1, 1 - left / t.total));
  return `<div class="rest${done ? ' finished' : ''}" id="rest-panel">
    <div class="ring"><svg viewBox="0 0 210 210" aria-hidden="true"><circle class="track" cx="105" cy="105" r="92"/><circle class="prog" id="rest-prog" cx="105" cy="105" r="92" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - pct)).toFixed(1)}"/></svg>
      <div class="t"><b class="num" id="rest-time">${done ? '¡Ya!' : fmtTime(left)}</b><span>${done ? 'a por la siguiente' : 'descanso'}</span></div></div>
    <p class="next"><b>${esc(t.label ?? '')}</b></p>
    ${done ? '' : `<div class="ctrl"><button class="btn" ${act('timer-add', { s: -15 })}>−15 s</button><button class="btn" ${act('timer-add', { s: 30 })}>+30 s</button></div>`}
    <div class="cta-dock" style="margin-top:6px"><button class="btn primary big" ${act('rest-done')}>${done ? 'Registrar la siguiente serie' : 'Saltar descanso'}</button></div>
  </div>`;
}

function editor(app, b, i, ex) {
  const d = draftFor(app, b);
  const ws = workingSets(b);
  const timed = isTimed(ex);
  const showKg = hasLoad(ex) && (ex.load === 'bw' || b.target.kg > 0 || d.kg > 0 || workingSets(b).some((x) => x.kg > 0) || loadableWith(ex, app.tags()));
  const jump = showKg && bigJump(ex, b.target.kg, d.kg);
  const kgRow = showKg ? `
    <div class="field-label"><span>${ex.load === 'bw' ? 'Lastre' : 'Peso'}</span><span>objetivo ${esc(kgLabel(ex, b.target.kg))}</span></div>
    <div class="stepper">
      <button ${act('kg', { i, d: -2.5 })} aria-label="Restar 2,5 kg">−2,5</button>
      <button ${act('kg', { i, d: -1 })} aria-label="Restar 1 kg">−1</button>
      <div class="val"><b class="num">${fmtKg(d.kg)}</b><small>kg</small></div>
      <button ${act('kg', { i, d: 1 })} aria-label="Sumar 1 kg">+1</button>
      <button ${act('kg', { i, d: 2.5 })} aria-label="Sumar 2,5 kg">+2,5</button>
    </div>` : '';
  const step = timed ? 5 : 1;
  return `<div class="editor">
    ${kgRow}
    <div class="field-label"><span>${timed ? 'Segundos' : 'Repeticiones'}</span><span>rango ${b.target.repMin}-${b.target.repMax}</span></div>
    <div class="stepper two">
      <button ${act('reps', { i, d: -step })} aria-label="Restar">−${step}</button>
      <div class="val"><b class="num">${d.reps}</b><small>${repsUnit(ex)}</small></div>
      <button ${act('reps', { i, d: step })} aria-label="Sumar">+${step}</button>
    </div>
    ${formKindForExercise(ex.id) ? `<button class="btn ghost wide sm" style="margin-top:10px" ${act('cam-open', { i })}>${ICON.camera} Contar con la cámara</button>` : ''}
    ${timed ? '' : isSimple(app) ? `<div class="field-label"><span>¿Cómo ha ido?</span></div>
    <div class="rir" style="grid-template-columns:repeat(3,minmax(0,1fr))" role="group" aria-label="Sensación">${FEEL.map(([v, l, h]) => `<button ${pressed(feelOf(d.rir) === v)} ${act('rir', { i, v })}>${l}<br><small>${h}</small></button>`).join('')}</div>` : `<div class="field-label"><span>Repeticiones que te quedaban (RIR)</span><span>objetivo ${b.target.rir >= 4 ? '4+' : b.target.rir}</span></div>
    <div class="rir" role="group" aria-label="RIR">${[0, 1, 2, 3, 4].map((v) => `<button ${pressed(d.rir === v)} ${act('rir', { i, v })}>${v === 4 ? '4+' : v}</button>`).join('')}</div>`}
    ${jump ? `<div class="msg warn jump">${esc(bigJumpMessage(ex, b.target.kg, d.kg))}</div>` : ''}
    ${d.dur ? `<p class="small muted" style="margin:12px 0 0">Tiempo de la serie: <b class="num" style="color:var(--tx)">${fmtTime(d.dur)}</b></p>` : ''}
    <div class="cta-dock" style="margin-top:14px"><div class="dock2">
      <button class="btn big" ${act('set-start', { i })} aria-label="Empezar serie con cronómetro">${ICON.play}<span>Empezar</span></button>
      <button class="btn primary big" ${act('log-set', { i })}>Serie ${ws.length + 1} hecha</button></div></div>
  </div>`;
}

function listSheet(app) {
  const s = app.state.active;
  openSheet(`<h2>Ejercicios de hoy</h2>${s.blocks.map((b, j) => {
    const ex = EX_BY_ID[b.exerciseId];
    const st = b.status === 'blocked' ? 'bloqueado' : blockComplete(b) ? 'hecho' : `${workingSets(b).length} de ${b.target.sets}`;
    return `<button class="ex-row" ${act('ex-jump', { i: j })}><span class="n">${j + 1}</span><span><strong>${esc(ex.name)}</strong><span class="t">${esc(st)}</span></span><span class="chev">›</span></button>`;
  }).join('')}
  <button class="btn ghost wide sm" style="margin-top:12px" ${act('discard')}>Descartar sesión</button>`);
}

// ── Hojas ───────────────────────────────────────────────────────────
function readinessSheet(app) {
  const r = app.ui.ready;
  const st = app.state;
  const q = (k, label, lo, hi) => `<div class="ready-q"><div class="field-label">${label}</div>
    <div class="scale">${[1, 2, 3, 4, 5].map((v) => `<button ${pressed(r[k] === v)} ${act('ready-set', { k, v })}>${v}</button>`).join('')}</div>
    <div class="ends"><span>${lo}</span><span>${hi}</span></div></div>`;
  const ok = r.sleep && r.energy && r.doms;
  const suggest = deloadSuggestion(st.sessions, st.plan, st.profile.bodyweight);
  const zonesQ = `<div class="field-label" style="margin-top:16px">¿Te molesta algo hoy?</div>
    <div class="chips"><button class="chip" ${pressed(!r.painOpen && !r.zones.length)} ${act('ready-nopain')}>Nada</button><button class="chip" ${pressed(r.painOpen || r.zones.length > 0)} ${act('ready-pain')}>Sí, algo${r.zones.length ? ` (${r.zones.length})` : ''}</button></div>
    ${r.painOpen ? `<div style="margin-top:12px">${zoneChips(r.zones, 'ready-zone')}<p class="small muted" style="margin:10px 0 0">Cambio por hoy los ejercicios que cargan esas zonas.</p></div>` : ''}`;
  const deloadBtn = st.sessions.length >= 4 ? `<button class="choice" ${pressed(r.deload)} ${act('ready-deload')}><strong>Semana de descarga</strong><span>${suggest ? 'Recomendada ahora. ' : ''}Mitad de series, −10 % de carga.</span></button>` : '';
  if (isSimple(app)) {
    const opts = [['cansado', 'Cansado', 'dormí mal o voy sin pilas', [2, 2, 3]], ['normal', 'Normal', 'un día cualquiera', [4, 3, 4]], ['genial', 'Con energía', 'descansado y con ganas', [5, 5, 5]]];
    openSheet(`<h2>¿Cómo llegas hoy${st.profile.name ? `, ${esc(st.profile.name)}` : ''}?</h2>
      <p class="muted small" style="margin-top:-4px">Con esto ajusto la sesión.</p>
      ${opts.map(([k, l, h, v]) => `<button class="choice" ${pressed(r.feel === k)} ${act('ready-feel', { k, v: v.join(',') })}><strong>${l}</strong><span>${h}</span></button>`).join('')}
      ${zonesQ}
      ${deloadBtn}
      <button class="btn primary big" ${ok ? '' : 'disabled'} ${act('start')}>Empezar</button>`);
    return;
  }
  openSheet(`
    <h2>¿Cómo llegas hoy${st.profile.name ? `, ${esc(st.profile.name)}` : ''}?</h2>
    <p class="muted small" style="margin-top:-4px">Quince segundos. Con esto ajusto la sesión.</p>
    ${q('sleep', 'Sueño de anoche', 'Fatal', 'Genial')}
    ${q('energy', 'Energía y estrés', 'Agotado', 'Con energía')}
    ${q('doms', 'Agujetas', 'Muchas', 'Ninguna')}
    ${zonesQ}
    ${deloadBtn}
    <button class="btn primary big" ${ok ? '' : 'disabled'} ${act('start')}>Empezar</button>`);
}

function painSheet(app) {
  const st = app.ui.pain;
  const { i, level, zone } = st;
  const b = app.state.active.blocks[i];
  const ex = EX_BY_ID[b.exerciseId];
  if (!zone) {
    const likely = [...new Set([...sensitiveZones(ex.id), ...loadZones(ex.id)])].filter((z) => ZONES[z]).slice(0, 6);
    openSheet(`<h2>¿Dónde lo notas?</h2>
      <p class="muted small" style="margin-top:-4px">En ${esc(ex.name.toLowerCase())}. Estas son las zonas que más carga.</p>
      <div class="chips">${likely.map((z) => `<button class="chip" ${act('pain-zone', { v: z })}>${esc(zoneName(z))}</button>`).join('')}</div>
      ${st.more ? `<div style="margin-top:14px">${zoneChips([], 'pain-zone')}</div>` : `<button class="btn ghost wide sm" style="margin-top:12px" ${act('pain-more')}>Otra zona</button>`}
      <div class="field-label" style="margin-top:18px">Otra cosa</div>
      ${Object.entries(RED_FLAGS).map(([k, f]) => `<button class="choice danger-choice" ${act('pain-zone', { v: k })}><strong>${esc(f.name)}</strong></button>`).join('')}`);
    return;
  }
  if (RED_FLAGS[zone]) {
    openSheet(`<h2>${esc(RED_FLAGS[zone].name)}</h2>
      <div class="msg warn alarm"><b>Esto no es una molestia muscular</b>${esc(RED_FLAGS[zone].text)}</div>
      <p class="small muted" style="margin-top:12px">Teléfono de emergencias: <b style="color:var(--tx)">112</b>.</p>
      <button class="btn primary big" style="margin-top:12px" ${act('pain-stop')}>Terminar la sesión</button>
      <button class="btn ghost wide" style="margin-top:8px" ${act('sheet-close')}>Volver</button>`);
    return;
  }
  const grid = `<div class="pain-grid">${Array.from({ length: 11 }, (_, v) => `<button class="z-${painZone(v)}" ${pressed(level === v)} ${act('pain-level', { v })}>${v}</button>`).join('')}</div>
    <div class="legend3"><span>0-2 seguir</span><span>3-4 ajustar</span><span>5+ parar</span></div>`;
  let resp = '';
  if (level !== null) {
    const m = painMessage(level, ex);
    const tip = ZONE_TIPS[zone];
    if (m.zone === 'verde') {
      resp = `${msg({ tone: 'ok', title: m.title, body: `${m.body}${tip ? ` ${tip}` : ''}` })}<button class="btn primary wide" style="margin-top:12px" ${act('pain-warm', { i })}>Añadir serie de aproximación</button>`;
    } else if (m.zone === 'ambar') {
      const alts = alternativesFor(ex.id, app.tags(), app.state.profile.injuries, { avoidZones: [zone] }).slice(0, 3);
      resp = `${msg({ tone: 'warn', title: m.title, body: `${tip ?? ''} ${m.body}`.trim() })}
        <div style="margin-top:6px">${alts.map((a) => `<button class="list-item" ${act('swap-to', { i, id: a.id })}><div class="grow"><strong>${esc(a.name)}</strong><span>Carga menos ${esc(zoneNameLower(zone))}</span></div><span class="chev">›</span></button>`).join('') || `<p class="small muted">No hay variantes que descarguen ${esc(zoneNameLower(zone))} con tu material.</p>`}</div>
        <button class="btn ghost wide" style="margin-top:8px" ${act('sheet-close')}>Sigo con tempo controlado</button>`;
    } else {
      const mob = [...(ZONE_MOBILITY[zone] ?? []), ...MOBILITY.filter((x) => x.zones.includes(zone)).map((x) => `${x.name}: ${x.dose}`)];
      const safe = safeAccessories(app, [zone]).slice(0, 3);
      const already = app.state.profile.injuries.includes(zone);
      resp = `${msg({ tone: 'warn', title: m.title, body: `${m.body}${tip ? ` ${tip}` : ''}` })}
        ${mob.length ? `<h3 style="margin-top:14px">Movilidad suave</h3>${mob.map((x) => `<div class="list-item"><div class="grow"><span style="color:var(--tx)">${esc(x)}</span></div></div>`).join('')}` : ''}
        ${safe.length ? `<h3 style="margin-top:14px">Un accesorio que no carga ${esc(zoneNameLower(zone))}</h3>${safe.map((a) => `<button class="list-item" ${act('add-safe', { i, id: a.id })}><div class="grow"><strong>${esc(a.name)}</strong><span>${esc(PATTERNS[a.pattern].name)}: añadir a la sesión</span></div><span class="chev">+</span></button>`).join('')}` : ''}
        ${already ? '' : `<button class="choice" style="margin-top:12px" ${act('pain-sensitive', { v: zone })}><strong>Añadir ${esc(zoneNameLower(zone))} a mis zonas sensibles</strong><span>Adapto tu plan para las próximas semanas.</span></button>`}
        <button class="btn ghost wide" style="margin-top:8px" ${act('sheet-close')}>Entendido</button>`;
    }
  }
  openSheet(`<h2>Molestia en ${esc(zoneNameLower(zone))}</h2>
    <p class="muted small" style="margin-top:-4px">${esc(ex.name)}. 0 = nada, 10 = dolor máximo. Sé sincero: esto te protege.</p>
    ${grid}<div style="margin-top:14px">${resp}</div>
    <button class="btn text" style="margin-top:6px" ${act('pain-rezone')}>Cambiar zona</button>`);
}

function safeAccessories(app, zones) {
  const used = new Set(app.state.active.blocks.map((b) => b.exerciseId));
  return EXERCISES.filter((e) => e.tier === 3 && !used.has(e.id) && isAvailable(e, app.tags(), app.state.profile.injuries) &&
    !loadZones(e.id).some((z) => zones.includes(z)));
}

function swapSheet(app, i) {
  const b = app.state.active.blocks[i];
  const others = app.state.active.blocks.filter((x, j) => j !== i).map((x) => x.exerciseId);
  const orig = EX_BY_ID[b.exerciseId];
  const alts = alternativesFor(b.exerciseId, app.tags(), app.state.profile.injuries, { exclude: others });
  const top = pickTop3(orig, alts);
  const rest = alts.filter((a) => !top.some((t) => t.ex === a));
  const row = (a, why) => `<div class="list-item"><button class="grow" style="text-align:left" ${act('swap-to', { i, id: a.id })}><strong>${esc(a.name)}</strong><span>${esc(why)}</span></button>
      <button class="btn sm ghost" ${act('guide', { id: a.id })}>Ver</button></div>`;
  openSheet(`<h2>Cambiar ${esc(orig.name.toLowerCase())}</h2>
    <p class="muted small" style="margin-top:-4px">Tres propuestas del entrenador, con tu material y cuidando tus zonas sensibles.</p>
    ${top.map((t) => row(t.ex, t.why)).join('') || '<p class="muted">No hay alternativas disponibles con tu material.</p>'}
    ${rest.length ? `<details><summary>Ver ${rest.length} más</summary>${rest.map((a) => row(a, `${PATTERNS[a.pattern].short}, ${a.tier === 1 ? 'básico' : a.tier === 2 ? 'compuesto' : 'accesorio'}`)).join('')}</details>` : ''}
    <button class="choice" style="margin-top:12px" ${pressed(app.ui.swapPlan)} ${act('swap-plan-toggle', { i })}><strong>Cambiar también en mi plan</strong><span>Si no, solo para hoy.</span></button>`);
}

// Las 3 mejores alternativas, cada una con un motivo distinto.
function pickTop3(orig, alts) {
  const out = [];
  const add = (ex, why) => { if (ex && !out.some((o) => o.ex === ex) && out.length < 3) out.push({ ex, why }); };
  add(alts[0], 'La más parecida: mismo movimiento y estímulo');
  const lessStress = alts.find((a) => a.stress.length < orig.stress.length);
  if (lessStress) add(lessStress, `Menos carga para ${orig.stress.map((z) => ({ hombro: 'el hombro', lumbar: 'la zona lumbar', rodilla: 'la rodilla', muneca: 'la muñeca' })[z]).join(' y ')}`);
  const noMachine = alts.find((a) => a.eq.some((g) => g.every((t) => ['bodyweight', 'dumbbell', 'band'].includes(t))));
  if (noMachine) add(noMachine, 'Sin barra ni máquina: por si están ocupadas');
  const easier = alts.find((a) => a.tier > orig.tier);
  if (easier) add(easier, 'Más sencilla técnicamente');
  for (const a of alts) add(a, 'Mismo patrón de movimiento');
  return out;
}

function summarySheet(app) {
  const { session, summary, msgs, next } = app.ui.summary;
  openSheet(`<h2>Sesión completada</h2>
    <div class="stat-row"><div class="stat"><b class="num">${summary.minutes}</b><span>minutos</span></div>
      <div class="stat"><b class="num">${summary.hardSets}</b><span>series efectivas</span></div>
      <div class="stat"><b class="num">${summary.tonnage >= 1000 ? `${(summary.tonnage / 1000).toFixed(1).replace('.', ',')} t` : `${summary.tonnage} kg`}</b><span>tonelaje</span></div></div>
    <div style="margin-top:12px">${msgs.map(msg).join('')}</div>
    ${next.length ? `<h3 style="margin-top:16px">La próxima vez</h3>${next.map((n) => `<div class="list-item"><div class="grow"><strong>${esc(n.name)}</strong><span>${esc(n.text)}</span></div></div>`).join('')}` : ''}
    <button class="btn primary big" style="margin-top:14px" ${act('summary-ok')}>Hecho</button>`);
  void session;
}

// ── Acciones ────────────────────────────────────────────────────────
export function todayActions(app) {
  const S = () => app.state.active;
  const block = (i) => S().blocks[Number(i)];
  const saveActive = () => app.save('active');

  function startTimerAfter(i) {
    const s = S();
    const next = nextCursor(s, i);
    const rest = restAfterSet(s, i, next, app.state.settings.restScale);
    if (next >= 0) { s.cursor = next; app.ui.open = next; }
    const nb = next >= 0 ? s.blocks[next] : null;
    const label = nb ? `Sigue: ${EX_BY_ID[nb.exerciseId].name} (serie ${workingSets(nb).length + 1})` : 'Último ejercicio terminado';
    if (next >= 0 || workingSets(s.blocks[i]).length) app.timer.start(rest, label);
  }

  const A = {
    'plan-ready-ok': () => { app.ui.planReady = false; app.render(); window.scrollTo(0, 0); },
    'pick-day': ({ i }) => { app.ui.pickDay = Number(i); app.ui.proposal = 0; app.render(); },
    'next-proposal': ({ n }) => { app.ui.proposal = ((app.ui.proposal ?? 0) + 1) % Number(n); app.render(); },
    'guide': ({ id }) => { const g = guideSheet(app, id); openSheet(g.html, { onMount: g.onMount }); },

    'start-open': ({ i, p }) => {
      app.ui.ready = { zones: [], painOpen: false, sleep: null, energy: null, doms: null, deload: !!deloadSuggestion(app.state.sessions, app.state.plan, app.state.profile.bodyweight), day: Number(i), proposal: Number(p ?? 0) };
      readinessSheet(app);
    },
    'ready-set': ({ k, v }) => { app.ui.ready[k] = Number(v); readinessSheet(app); },
    'ready-nopain': () => { app.ui.ready.painOpen = false; app.ui.ready.zones = []; readinessSheet(app); },
    'ready-pain': () => { app.ui.ready.painOpen = true; readinessSheet(app); },
    'ready-zone': ({ v }) => { const z = app.ui.ready.zones; const k = z.indexOf(v); if (k >= 0) z.splice(k, 1); else z.push(v); readinessSheet(app); },
    'ready-feel': ({ k, v }) => {
      const [sleep, energy, doms] = v.split(',').map(Number);
      Object.assign(app.ui.ready, { feel: k, sleep, energy, doms });
      readinessSheet(app);
    },
    'ready-deload': () => { app.ui.ready.deload = !app.ui.ready.deload; readinessSheet(app); },
    'start': async () => {
      const r = app.ui.ready;
      const readiness = readinessScore(r);
      const override = r.proposal ? dayProposals(app.state.plan, r.day, app.state.profile)[r.proposal].day : null;
      const s = buildSession(app.state, r.day, readiness, { deload: r.deload, day: override, painZones: r.zones });
      app.state.active = s;
      app.ui.open = 0; app.ui.draft = {}; app.ui.extra = {}; app.ui.pickDay = null; app.ui.proposal = 0;
      app.ui.banner = [careMessage(s, (id) => EX_BY_ID[id].name, zoneNameLower), readinessMessage(readiness, s.adjustments), brakeMessage(s.brake)].filter(Boolean);
      for (const z of r.zones) app.state.painLog[`zona:${z}`] = { level: 3, date: Date.now(), zone: z, zoneName: zoneNameLower(z) };
      if (r.zones.length) await app.save('painLog');
      closeSheet();
      await saveActive();
      app.render(); window.scrollTo(0, 0);
    },
    'banner-ok': () => { app.ui.banner = []; app.render(); },

    'ex-open': ({ i }) => { app.ui.open = Number(i); app.ui.restDismissed = Number(i) !== S().cursor; app.render(); window.scrollTo(0, 0); },
    'ex-jump': ({ i }) => { closeSheet(); app.ui.open = Number(i); app.ui.restDismissed = true; app.render(); window.scrollTo(0, 0); },
    'list-open': () => listSheet(app),
    'notes-open': ({ i }) => {
      const b = block(i);
      const lines = [...exerciseNote(b, app.state), setNote(b, workingSets(b).length)].filter(Boolean);
      openSheet(`<h2>Tu entrenador</h2>${lines.map((x) => `<div class="coach" style="margin-bottom:14px"><div class="dot">E</div><div>${esc(x)}</div></div>`).join('')}
        <ol class="cues" style="margin-top:6px">${EX_BY_ID[b.exerciseId].cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ol>
        <button class="btn primary wide" style="margin-top:14px" ${act('sheet-close')}>Entendido</button>`);
    },
    'rest-done': () => { app.ui.restDismissed = true; app.timer.stop(); app.render(); },
    'kg': ({ i, d }) => {
      const b = block(i); const ex = EX_BY_ID[b.exerciseId];
      const dr = draftFor(app, b);
      dr.kg = Math.max(0, Math.round((dr.kg + Number(d)) * 100) / 100);
      if (ex.load !== 'bw') dr.kg = Math.max(0, dr.kg);
      app.render();
    },
    'reps': ({ i, d }) => { const dr = draftFor(app, block(i)); dr.reps = Math.max(1, dr.reps + Number(d)); app.render(); },
    'rir': ({ i, v }) => { draftFor(app, block(i)).rir = Number(v); app.render(); },
    'set-start': ({ i }) => {
      const b = block(i);
      const ex = EX_BY_ID[b.exerciseId];
      app.timer.stop();
      openSetMode(app, b, { onDone: (secs) => {
        const d = draftFor(app, b);
        d.dur = secs;
        if (isTimed(ex)) d.reps = Math.max(1, secs);
        app.render();
        toast(isTimed(ex) ? `${secs} segundos registrados` : `Tiempo guardado: ${fmtTime(secs)}. Ajusta repeticiones y sensación y confirma.`, 'ok', 3000);
      } });
    },
    'cam-open': ({ i }) => {
      const b = block(i);
      openFormCheck(app, b.exerciseId, { onUseReps: (n) => { if (!n) return; draftFor(app, b).reps = n; app.render(); toast(`${n} repeticiones contadas con la cámara`, 'ok', 2200); } });
    },
    'extra': ({ i }) => { app.ui.extra[block(i).uid] = true; app.render(); },

    'log-set': async ({ i }) => {
      i = Number(i);
      const s = S(); const b = s.blocks[i]; const ex = EX_BY_ID[b.exerciseId];
      const d = draftFor(app, b);
      const set = { kg: hasLoad(ex) ? d.kg : 0, reps: d.reps, rir: isTimed(ex) ? 2 : d.rir, at: Date.now(), ...(d.dur ? { dur: d.dur } : {}) };
      const rec = detectRecord([...app.state.sessions, s], b.exerciseId, set, app.state.profile.bodyweight);
      b.sets.push(set);
      if (workingSets(b).length >= b.target.sets) { b.status = 'done'; delete app.ui.extra[b.uid]; }
      delete app.ui.draft[b.uid];
      app.vibrate(30);
      if (rec) toast(recordMessage(rec, ex), 'ok');
      else if (set.rir === 0 && failureMessage(b)) toast(failureMessage(b), 'warn', 6000);
      else {
        const setsDone = s.blocks.reduce((a, x) => a + workingSets(x).length, 0);
        const totalSets = s.blocks.reduce((a, x) => a + (x.status === 'blocked' || x.status === 'skipped' ? workingSets(x).length : Math.max(x.target.sets, workingSets(x).length)), 0);
        const cheer = cheerFor({ block: b, set, session: s, setsDone, totalSets });
        if (cheer) toast(cheer.text, 'ok', 2200);
      }
      app.ui.restDismissed = false;
      startTimerAfter(i);
      await saveActive();
      app.render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    'warm': async ({ i, j }) => {
      const b = block(i); j = Number(j);
      const done = b.sets.filter((x) => x.warmup).length;
      if (j < done) { // desmarcar la última aproximación
        const k = b.sets.map((x) => x.warmup).lastIndexOf(true);
        if (k >= 0) b.sets.splice(k, 1);
      } else {
        const w = b.warmupPlan[done];
        b.sets.push({ kg: w.kg, reps: w.reps, rir: 4, warmup: true, at: Date.now() });
        app.timer.start(45, 'Aproximación: descanso breve', null, 'warm');
      }
      await saveActive(); app.render();
    },
    'del-set': async ({ i, j }) => {
      const b = block(i);
      b.sets.splice(Number(j), 1);
      if (b.status === 'done' && workingSets(b).length < b.target.sets) b.status = 'pending';
      await saveActive(); app.render();
    },
    'skip': async ({ i }) => {
      const b = block(i);
      b.status = workingSets(b).length ? 'done' : 'skipped';
      const next = nextCursor(S(), Number(i));
      if (next >= 0) { S().cursor = next; app.ui.open = next; }
      await saveActive(); app.render();
    },

    'pain-open': ({ i }) => { app.ui.pain = { i: Number(i), level: null, zone: null, more: false }; painSheet(app); },
    'pain-more': () => { app.ui.pain.more = true; painSheet(app); },
    'pain-zone': ({ v }) => { app.ui.pain.zone = v; app.ui.pain.level = null; painSheet(app); },
    'pain-rezone': () => { app.ui.pain.zone = null; app.ui.pain.level = null; painSheet(app); },
    'pain-stop': async () => {
      closeSheet();
      const s = S();
      if (!s.blocks.some((b) => workingSets(b).length)) return discard();
      // Se cierra lo hecho hasta ahora, sin preguntar por las series pendientes.
      for (const b of s.blocks) if (b.status === 'pending') b.status = workingSets(b).length ? 'done' : 'skipped';
      s.stoppedFor = app.ui.pain?.zone;
      await A.finish();
    },
    'pain-sensitive': async ({ v }) => {
      const p = app.state.profile;
      if (!p.injuries.includes(v)) p.injuries.push(v);
      app.state.plan = { ...generatePlan(p), nextDay: app.state.plan.nextDay };
      await app.save('profile', 'plan');
      toast(`${zoneName(v)} añadida a tus zonas sensibles. Plan adaptado desde la próxima sesión.`, 'ok', 3500);
      painSheet(app);
    },
    'pain-level': async ({ v }) => {
      v = Number(v);
      const { i } = app.ui.pain;
      const b = block(i);
      app.ui.pain.level = v;
      b.pain = Math.max(b.pain ?? 0, v);
      b.painZone = app.ui.pain.zone;
      app.state.painLog[b.exerciseId] = { level: v, date: Date.now(), zone: app.ui.pain.zone, zoneName: zoneNameLower(app.ui.pain.zone) };
      if (painZone(v) === 'rojo') {
        b.status = 'blocked';
        const next = nextCursor(S(), i);
        if (next >= 0) { S().cursor = next; app.ui.open = next; }
      }
      await app.save('painLog', 'active');
      painSheet(app); app.render();
    },
    'pain-warm': async ({ i }) => {
      const b = block(i); const ex = EX_BY_ID[b.exerciseId];
      const kg = hasLoad(ex) && ex.load !== 'bw' ? roundLoad(Math.max(b.target.kg * 0.5, 0), ex) : 0;
      b.warmupPlan = [...(b.warmupPlan ?? []), { kg, reps: 8 }].sort((a, c) => a.kg - c.kg);
      closeSheet(); await saveActive(); app.render();
    },
    'swap-open': ({ i }) => { app.ui.swapPlan = false; swapSheet(app, Number(i)); },
    'swap-plan-toggle': ({ i }) => { app.ui.swapPlan = !app.ui.swapPlan; swapSheet(app, Number(i)); },
    'swap-to': async ({ i, id }) => {
      i = Number(i);
      const s = S(); const old = s.blocks[i];
      const slotLike = { exerciseId: id, sets: old.target.sets, repMin: old.target.repMin, repMax: old.target.repMax, rir: old.target.rir };
      const p = prescribe(slotLike, app.state.sessions, { tags: app.tags() });
      const ex = EX_BY_ID[id];
      const nb = { ...structuredClone(old), uid: uid('blk'), exerciseId: id, pattern: ex.pattern, swappedFrom: old.exerciseId,
        target: { ...old.target, kg: p.kg, reps: p.reps }, prescription: { reason: p.reason, last: p.last, plannedKg: p.kg },
        warmupPlan: warmupPlan(ex, p.kg, old.role), sets: [], status: 'pending', pain: null };
      if (workingSets(old).length) { old.status = 'done'; nb.target.sets = Math.max(1, old.target.sets - workingSets(old).length); s.blocks.splice(i + 1, 0, nb); i += 1; }
      else s.blocks[i] = nb;
      if (app.ui.swapPlan) {
        const slot = app.state.plan.days[s.dayIndex]?.slots.find((x) => x.uid === old.slotUid);
        if (slot) { slot.exerciseId = id; slot.pattern = ex.pattern; await app.save('plan'); }
      }
      s.cursor = i; app.ui.open = i;
      closeSheet(); await saveActive(); app.render();
      toast(`Cambiado a ${ex.name}`, 'ok', 2500);
    },
    'add-safe': async ({ i, id }) => {
      const ex = EX_BY_ID[id];
      const sch = scheme(app.state.profile.goal, 'accessory', app.state.profile.level, ex, app.state.profile.age);
      const p = prescribe({ exerciseId: id, ...sch }, app.state.sessions, { tags: app.tags() });
      const nb = { uid: uid('blk'), exerciseId: id, pattern: ex.pattern, role: 'accessory', rest: sch.rest,
        target: { sets: Math.min(2, sch.sets), repMin: sch.repMin, repMax: sch.repMax, rir: sch.rir, kg: p.kg, reps: p.reps },
        prescription: { reason: p.reason, last: p.last, plannedKg: p.kg }, warmupPlan: [], sets: [], pain: null, status: 'pending' };
      S().blocks.splice(Number(i) + 1, 0, nb);
      S().cursor = Number(i) + 1; app.ui.open = Number(i) + 1;
      closeSheet(); await saveActive(); app.render();
    },

    'finish': async () => {
      const s = S();
      const pending = s.blocks.some((b) => b.status === 'pending' && workingSets(b).length < b.target.sets);
      if (!s.blocks.some((b) => workingSets(b).length)) {
        if (await askConfirm('No has registrado ninguna serie. ¿Descartar la sesión?')) return discard();
        return;
      }
      if (pending && !(await askConfirm('Quedan series sin hacer. ¿Terminar la sesión igualmente?'))) return;
      app.timer.stop();
      const before = [...app.state.sessions];
      const summary = finishSession(app.state);
      const session = app.state.sessions[app.state.sessions.length - 1];
      const msgs = closingMessages(summary, app.state, session);
      const next = [];
      const plan = app.state.plan;
      for (const b of session.blocks) {
        const slot = plan.days[session.dayIndex]?.slots.find((x) => x.uid === b.slotUid && x.exerciseId === b.exerciseId);
        if (!slot) continue;
        const ex = EX_BY_ID[b.exerciseId];
        const p = prescribe(slot, app.state.sessions);
        if (p.reason === 'subida') next.push({ name: ex.name, text: `Subimos a ${kgLabel(ex, p.kg)}` });
        else if (p.reason === 'bajada') next.push({ name: ex.name, text: `Bajamos a ${kgLabel(ex, p.kg)} para consolidar` });
        else if (p.reason === 'reps') next.push({ name: ex.name, text: `Mismo peso, buscamos ${p.reps} ${repsUnit(ex)}` });
      }
      await app.store.putSession(session);
      await app.save('active', 'plan');
      const target = app.state.profile.days;
      const earned = newlyEarned(before, app.state.sessions, target);
      const goal = nextGoal(app.state.sessions, target);
      app.ui = { ...app.ui, banner: [], open: null, draft: {}, extra: {}, summary: null };
      app.render(); window.scrollTo(0, 0);
      openCelebration(app, { session, summary, msgs, next, earned, goal });
    },
    'summary-ok': () => { closeSheet(); app.ui.summary = null; app.render(); },
    'discard': async () => { if (await askConfirm('¿Descartar esta sesión? No se guardará nada de lo registrado.')) await discard(); },
  };
  return A;

  async function discard() {
    app.timer.stop();
    app.state.active = null;
    app.ui.banner = []; app.ui.draft = {};
    await saveActive();
    app.render();
  }
}

// Reloj de la sesión: se actualiza sin re-renderizar la vista.
export function tickElapsed(app) {
  const el = document.getElementById('elapsed');
  if (el && app.state.active) el.textContent = fmtTime((Date.now() - app.state.active.startedAt) / 1000);
}
