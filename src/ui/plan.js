// Vista "Plan": estructura semanal editable y biblioteca de ejercicios.

import { esc, act, pressed, ICON, openSheet, closeSheet, toast, askConfirm } from './dom.js';
import { EX_BY_ID, PATTERNS, EXERCISES } from '../core/exercises.js';
import { isAvailable } from '../core/engine.js';
import { contraZones } from '../core/zones.js';
import { estimateMinutes, generatePlan, makeSlot, candidatesFor, adaptations, excludedByProfile } from '../core/planner.js';
import { targetLabel } from '../core/coach.js';
import { guideSheet } from './sheets.js';

const ROLE = { main: 'Básico', secondary: 'Compuesto', accessory: 'Accesorio' };

export function renderPlan(app) {
  const { plan, profile } = app.state;
  const di = Math.min(app.ui.planDay ?? 0, plan.days.length - 1);
  const day = plan.days[di];
  const est = estimateMinutes(day);
  const pct = Math.min(100, (est / profile.minutes) * 100);
  const lib = app.ui.libPattern ?? 'empuje_h';
  const tags = app.tags();
  return `
    <div class="topbar"><div><h1>Plan</h1><div class="sub">${plan.days.length} días · ${profile.minutes} min por sesión</div></div></div>
    <div class="tabs">${plan.days.map((d, i) => `<button ${pressed(i === di)} ${act('plan-day', { i })}>${esc(d.name)}</button>`).join('')}</div>
    <div class="card" style="margin-top:10px">
      <div class="row between"><div><h3>${esc(day.name)}</h3><div class="small muted">${esc(day.focus)}${i18nNext(plan, di)}</div></div>
        <span class="tag ${est > profile.minutes ? 'warn' : 'acc'}">~${est} / ${profile.minutes} min</span></div>
      <div class="budget ${est > profile.minutes ? 'over' : ''}"><i style="width:${pct}%"></i></div>
      <div style="margin-top:6px">${day.slots.map((s, j) => {
        const ex = EX_BY_ID[s.exerciseId];
        return `<button class="list-item" ${act('slot-open', { d: di, j })}>
          <div class="grow"><strong>${esc(ex.name)}${s.ss ? `<span class="ss-tag">SS ${s.ss}</span>` : ''}</strong>
          <span>${esc(ROLE[s.role])} · ${esc(targetLabel(s, ex))} · ${Math.round(s.rest / 15) * 15} s</span></div><span class="chev">›</span></button>`;
      }).join('')}</div>
      <div class="grid2" style="margin-top:10px">
        <button class="btn ghost sm" ${act('slot-add', { d: di })}>${ICON.plus} Añadir ejercicio</button>
        <button class="btn ghost sm" ${act('plan-next', { d: di })}>Hacer el próximo</button>
      </div>
    </div>

    <details class="card"><summary>Cómo se ha adaptado el plan a ti</summary>
      <ul style="margin:8px 0 0;padding-left:20px" class="stack small">${adaptations(profile).map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
    </details>
    <button class="btn ghost wide" ${act('plan-regen')}>Regenerar plan desde mi perfil</button>

    <h2>Biblioteca de ejercicios</h2>
    <div class="tabs">${Object.entries(PATTERNS).map(([k, v]) => `<button ${pressed(k === lib)} ${act('lib-pattern', { p: k })}>${esc(v.short)}</button>`).join('')}</div>
    <div class="card" style="margin-top:10px">${EXERCISES.filter((e) => e.pattern === lib).map((e) => {
      const ok = isAvailable(e, tags, profile.injuries);
      return `<button class="list-item" ${act('guide', { id: e.id })}><div class="grow"><strong>${esc(e.name)}</strong>
        <span>${ok ? 'Disponible para ti' : contraZones(e.id).some((z) => profile.injuries.includes(z)) ? 'Evitado por tus zonas sensibles' : 'Requiere otro material'}</span></div><span class="chev">›</span></button>`;
    }).join('')}</div>`;
}

const i18nNext = (plan, di) => (plan.nextDay === di ? ' · próxima sesión' : '');

function slotSheet(app, d, j) {
  const slot = app.state.plan.days[d].slots[j];
  const ex = EX_BY_ID[slot.exerciseId];
  const p = app.state.profile;
  const cands = candidatesFor(slot.pattern, slot.role, app.tags(), p.injuries, excludedByProfile(p)).filter((c) => c.id !== ex.id);
  const ranges = [[3, 5], [5, 7], [6, 8], [8, 10], [8, 12], [10, 15], [12, 15], [20, 40], [30, 45]];
  openSheet(`
    <div class="row between"><span class="tag acc">${esc(PATTERNS[slot.pattern].name)}</span><button class="btn sm ghost" ${act('guide', { id: ex.id })}>Cómo se hace</button></div>
    <h2>${esc(ex.name)}</h2>
    <div class="field-label">Series</div>
    <div class="stepper two"><button ${act('slot-edit', { d, j, k: 'sets', v: -1 })}>−1</button><div class="val"><b class="num">${slot.sets}</b><small>series</small></div><button ${act('slot-edit', { d, j, k: 'sets', v: 1 })}>+1</button></div>
    <div class="field-label">Rango de repeticiones</div>
    <div class="chips">${ranges.map(([a, b]) => `<button class="chip" ${pressed(slot.repMin === a && slot.repMax === b)} ${act('slot-range', { d, j, a, b })}>${a}-${b}</button>`).join('')}</div>
    <div class="field-label">RIR objetivo</div>
    <div class="rir">${[0, 1, 2, 3, 4].map((v) => `<button ${pressed(slot.rir === v)} ${act('slot-edit', { d, j, k: 'rir', set: v })}>${v === 4 ? '4+' : v}</button>`).join('')}</div>
    <div class="field-label">Descanso</div>
    <div class="stepper two"><button ${act('slot-edit', { d, j, k: 'rest', v: -15 })}>−15</button><div class="val"><b class="num">${slot.rest}</b><small>segundos</small></div><button ${act('slot-edit', { d, j, k: 'rest', v: 15 })}>+15</button></div>
    <div class="grid2" style="margin-top:14px">
      <button class="btn ghost sm" ${j === 0 ? 'disabled' : ''} ${act('slot-move', { d, j, v: -1 })}>${ICON.up} Subir</button>
      <button class="btn ghost sm" ${j === app.state.plan.days[d].slots.length - 1 ? 'disabled' : ''} ${act('slot-move', { d, j, v: 1 })}>${ICON.down} Bajar</button>
    </div>
    ${cands.length ? `<h3 style="margin-top:16px">Cambiar por</h3>${cands.slice(0, 8).map((c) => `<button class="list-item" ${act('slot-swap', { d, j, id: c.id })}><div class="grow"><strong>${esc(c.name)}</strong><span>${esc(ROLE[c.tier === 1 ? 'main' : c.tier === 2 ? 'secondary' : 'accessory'])}</span></div><span class="chev">›</span></button>`).join('')}` : ''}
    <button class="btn danger wide" style="margin-top:14px" ${act('slot-del', { d, j })}>Quitar del día</button>`);
}

function addSheet(app, d, pattern) {
  const p = app.state.profile;
  const used = new Set(app.state.plan.days[d].slots.map((s) => s.exerciseId));
  const list = pattern ? candidatesFor(pattern, 'accessory', app.tags(), p.injuries, excludedByProfile(p)).filter((e) => !used.has(e.id)) : [];
  openSheet(`<h2>Añadir ejercicio</h2>
    <div class="tabs">${Object.entries(PATTERNS).map(([k, v]) => `<button ${pressed(k === pattern)} ${act('slot-add-pattern', { d, p: k })}>${esc(v.short)}</button>`).join('')}</div>
    <div style="margin-top:8px">${pattern ? (list.map((e) => `<button class="list-item" ${act('slot-add-ex', { d, id: e.id })}><div class="grow"><strong>${esc(e.name)}</strong><span>${esc(ROLE[e.tier === 1 ? 'main' : e.tier === 2 ? 'secondary' : 'accessory'])}</span></div><span class="chev">+</span></button>`).join('') || '<p class="muted">No hay más ejercicios disponibles de este patrón.</p>') : '<p class="muted">Elige un patrón de movimiento.</p>'}</div>`);
}

export function planActions(app) {
  const save = () => app.save('plan');
  const slotOf = (d, j) => app.state.plan.days[Number(d)].slots[Number(j)];
  return {
    'plan-day': ({ i }) => { app.ui.planDay = Number(i); app.render(); },
    'lib-pattern': ({ p }) => { app.ui.libPattern = p; app.render(); },
    'guide': ({ id }) => { const g = guideSheet(app, id); openSheet(g.html, { onMount: g.onMount }); },
    'plan-next': async ({ d }) => { app.state.plan.nextDay = Number(d); await save(); app.render(); toast('Será tu próxima sesión', 'ok', 2000); },
    'slot-open': ({ d, j }) => slotSheet(app, Number(d), Number(j)),
    'slot-edit': async ({ d, j, k, v, set }) => {
      const s = slotOf(d, j);
      if (set !== undefined) s[k] = Number(set);
      else s[k] = Math.max(k === 'sets' ? 1 : 30, Math.min(k === 'sets' ? 8 : 300, s[k] + Number(v)));
      await save(); slotSheet(app, Number(d), Number(j)); app.render();
    },
    'slot-range': async ({ d, j, a, b }) => { const s = slotOf(d, j); s.repMin = Number(a); s.repMax = Number(b); await save(); slotSheet(app, Number(d), Number(j)); app.render(); },
    'slot-move': async ({ d, j, v }) => {
      const arr = app.state.plan.days[Number(d)].slots; j = Number(j);
      const k = j + Number(v);
      [arr[j], arr[k]] = [arr[k], arr[j]];
      await save(); slotSheet(app, Number(d), k); app.render();
    },
    'slot-swap': async ({ d, j, id }) => {
      const s = slotOf(d, j);
      s.exerciseId = id; s.pattern = EX_BY_ID[id].pattern;
      await save(); closeSheet(); app.render(); toast(`Cambiado a ${EX_BY_ID[id].name}`, 'ok', 2000);
    },
    'slot-del': async ({ d, j }) => {
      const arr = app.state.plan.days[Number(d)].slots;
      const [rm] = arr.splice(Number(j), 1);
      if (rm?.ss) for (const o of arr) if (o.ss === rm.ss) delete o.ss;
      await save(); closeSheet(); app.render();
    },
    'slot-add': ({ d }) => addSheet(app, Number(d), null),
    'slot-add-pattern': ({ d, p }) => addSheet(app, Number(d), p),
    'slot-add-ex': async ({ d, id }) => {
      const ex = EX_BY_ID[id];
      const role = ex.tier === 1 ? 'secondary' : ex.tier === 2 ? 'secondary' : 'accessory';
      app.state.plan.days[Number(d)].slots.push(makeSlot(id, role, app.state.profile));
      await save(); closeSheet(); app.render();
    },
    'plan-regen': async () => {
      if (!(await askConfirm('Se generará un plan nuevo a partir de tu perfil. Tu historial se conserva. ¿Continuar?'))) return;
      app.state.plan = generatePlan(app.state.profile);
      app.ui.planDay = 0;
      await save(); app.render(); toast('Plan regenerado', 'ok', 2000);
    },
  };
}
