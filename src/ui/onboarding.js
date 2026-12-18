// Onboarding conversacional en 5 pasos.

import { esc, act, pressed } from './dom.js';
import { LEVELS, GOALS, MINUTES, EQUIP_BASES, EQUIP_EXTRAS } from '../core/schema.js';
import { EQUIPMENT_TAGS, INJURY_ZONES } from '../core/exercises.js';
import { generatePlan } from '../core/planner.js';

const GOAL_DESC = {
  fuerza: 'Mover más kilos en los básicos. Series cortas y descansos largos.',
  hipertrofia: 'Ganar músculo. Rangos medios y volumen suficiente.',
  recomp: 'Perder grasa conservando o ganando músculo.',
  salud: 'Moverte bien muchos años. Esfuerzo moderado y articulaciones felices.',
};

export function initOnboarding(app, prefill) {
  app.ob = {
    step: prefill ? 0 : 'mode',
    mode: 'avanzado',
    d: { name: '', age: 30, bodyweight: 75, level: null, goal: null, days: 3, minutes: 60, equipBase: null, equipExtras: [], injuries: [], ...(prefill ?? {}) },
  };
}

const STEPS = 5;
const SIMPLE_STEPS = ['s1', 's2'];

export function renderOnboarding(app) {
  const { step, d, mode } = app.ob;
  const order = mode === 'simple' ? SIMPLE_STEPS : [0, 1, 2, 3, 4];
  const pos = order.indexOf(step);
  const dots = step === 'mode' ? '' : order.map((_, i) => `<i class="${i <= pos ? 'on' : ''}"></i>`).join('');
  const last = pos === order.length - 1;
  let body = '';
  let canNext = true;

  if (step === 'mode') {
    return `<div class="ob">
      <div class="grow">
        <h1>Hola. Soy tu entrenador.</h1>
        <label class="field-label" for="ob-name" style="margin-top:6px">¿Cómo te llamas?</label>
        <input id="ob-name" class="input" data-input="ob-name" value="${esc(d.name)}" autocomplete="given-name" autocapitalize="words" maxlength="30" placeholder="Tu nombre" enterkeyhint="done">
        <p class="small" id="ob-name-hint" style="color:var(--warn);margin:6px 0 0" hidden>Escribe tu nombre para seguir.</p>
        <p class="lead" style="margin-top:22px">¿Cuánto quieres contarme?</p>
        <button class="choice" ${act('ob-mode', { v: 'simple' })}><strong>Rápido · 4 preguntas</strong><span>Dónde entrenas, cuántos días, tu edad y si algo te molesta. El resto lo decido yo con criterio prudente.</span></button>
        <button class="choice" ${act('ob-mode', { v: 'avanzado' })}><strong>Completo · 5 pasos</strong><span>Objetivo, experiencia, tiempo por sesión y material exacto. Para quien ya sabe lo que busca.</span></button>
        <p class="small muted" style="margin-top:12px">Podrás cambiar cualquier dato y el nivel de detalle desde Perfil.</p>
        <button class="btn ghost wide sm" style="margin-top:14px" ${act('import-open')}>Ya tengo una copia de seguridad</button>
      </div></div>`;
  }

  if (step === 's1') {
    canNext = !!d.equipBase;
    body = `
      <h1>¿Dónde vas a entrenar?</h1>
      <p class="lead">Así nunca te pido algo que no puedas hacer.</p>
      ${[['gym', 'En un gimnasio'], ['home', 'En casa, con barra y mancuernas'], ['db', 'En casa, con mancuernas o bandas'], ['bw', 'Sin material, con mi cuerpo']].map(([k, v]) => `<button class="choice" ${pressed(d.equipBase === k)} ${act('ob-set', { k: 'equipBase', v: k })}><strong>${esc(v)}</strong></button>`).join('')}
      <div class="field-label">¿Cuántos días a la semana?</div>
      <div class="chips">${[2, 3, 4, 5].map((n) => `<button class="chip" ${pressed(d.days === n)} ${act('ob-set', { k: 'days', v: n, n: 1 })}>${n}</button>`).join('')}</div>`;
  } else if (step === 's2') {
    body = `
      <h1>Dos cosas para cuidarte</h1>
      <p class="lead">Tu edad y tus molestias deciden cuánto margen dejamos.</p>
      <div class="field-label">Edad</div>
      <div class="stepper">
        <button ${act('ob-num', { k: 'age', d: -5 })}>−5</button>
        <button ${act('ob-num', { k: 'age', d: -1 })}>−1</button>
        <div class="val"><b class="num">${d.age}</b><small>años</small></div>
        <button ${act('ob-num', { k: 'age', d: 1 })}>+1</button>
        <button ${act('ob-num', { k: 'age', d: 5 })}>+5</button>
      </div>
      <div class="field-label">¿Te molesta algo?</div>
      <div class="chips">
        ${Object.entries(INJURY_ZONES).map(([k, v]) => `<button class="chip" ${pressed(d.injuries.includes(k))} ${act('ob-toggle', { k: 'injuries', v: k })}>${esc(v)}</button>`).join('')}
        <button class="chip" ${pressed(!d.injuries.length)} ${act('ob-clear-inj')}>Nada</button>
      </div>
      <div class="card" style="margin-top:20px"><div class="coach"><div class="dot">E</div><div>${esc(d.name ? d.name + ', e' : 'E')}mpezamos con sesiones de 45 minutos, cargas prudentes y objetivo de ponerte fuerte y en forma. Iré ajustando según cómo respondas.</div></div></div>`;
  } else if (step === 0) {
    canNext = !!d.level;
    body = `
      <h1>Hola. Vamos a conocerte.</h1>
      <p class="lead">Cinco pasos rápidos para que cada sesión esté hecha a tu medida. Nada de rutinas genéricas.</p>
      <div class="field-label">Edad</div>
      <div class="stepper two">
        <button ${act('ob-num', { k: 'age', d: -1 })} aria-label="Restar un año">−1</button>
        <div class="val"><b class="num">${d.age}</b><small>años</small></div>
        <button ${act('ob-num', { k: 'age', d: 1 })} aria-label="Sumar un año">+1</button>
      </div>
      <div class="field-label">Peso corporal</div>
      <div class="stepper">
        <button ${act('ob-num', { k: 'bodyweight', d: -5 })}>−5</button>
        <button ${act('ob-num', { k: 'bodyweight', d: -0.5 })}>−0,5</button>
        <div class="val"><b class="num">${String(d.bodyweight).replace('.', ',')}</b><small>kg</small></div>
        <button ${act('ob-num', { k: 'bodyweight', d: 0.5 })}>+0,5</button>
        <button ${act('ob-num', { k: 'bodyweight', d: 5 })}>+5</button>
      </div>
      <div class="field-label">Experiencia real con pesas</div>
      ${Object.entries(LEVELS).map(([k, v]) => `<button class="choice" ${pressed(d.level === k)} ${act('ob-set', { k: 'level', v: k })}><strong>${esc(v)}</strong></button>`).join('')}
      <button class="btn ghost wide sm" style="margin-top:10px" ${act('import-open')}>Ya tengo una copia de seguridad</button>`;
  } else if (step === 1) {
    canNext = !!d.goal;
    body = `
      <h1>¿Qué buscas, sobre todo?</h1>
      <p class="lead">Todo suma, pero el objetivo principal decide las series, repeticiones y descansos.</p>
      ${Object.entries(GOALS).map(([k, v]) => `<button class="choice" ${pressed(d.goal === k)} ${act('ob-set', { k: 'goal', v: k })}><strong>${esc(v)}</strong><span>${esc(GOAL_DESC[k])}</span></button>`).join('')}`;
  } else if (step === 2) {
    body = `
      <h1>Tu tiempo real</h1>
      <p class="lead">Sé honesto: un plan que cumples vale más que uno perfecto que abandonas.</p>
      <div class="field-label">Días por semana</div>
      <div class="chips">${[2, 3, 4, 5, 6].map((n) => `<button class="chip" ${pressed(d.days === n)} ${act('ob-set', { k: 'days', v: n, n: 1 })}>${n}</button>`).join('')}</div>
      <div class="field-label">Minutos por sesión</div>
      <div class="chips">${MINUTES.map((n) => `<button class="chip" ${pressed(d.minutes === n)} ${act('ob-set', { k: 'minutes', v: n, n: 1 })}>${n === 75 ? '75+' : n}</button>`).join('')}</div>
      <p class="muted small" style="margin-top:14px">Si el tiempo aprieta, agrupo accesorios en superseries y recorto lo que menos aporta.</p>`;
  } else if (step === 3) {
    canNext = !!d.equipBase;
    const baseTags = new Set(EQUIP_BASES[d.equipBase]?.tags ?? []);
    const extras = EQUIP_EXTRAS.filter((t) => !baseTags.has(t));
    body = `
      <h1>¿Con qué entrenas?</h1>
      <p class="lead">Nunca te pediré un ejercicio para el que no tengas material.</p>
      ${Object.entries(EQUIP_BASES).map(([k, v]) => `<button class="choice" ${pressed(d.equipBase === k)} ${act('ob-set', { k: 'equipBase', v: k })}><strong>${esc(v.name)}</strong></button>`).join('')}
      ${d.equipBase && extras.length ? `<div class="field-label">¿Tienes también…?</div>
      <div class="chips">${extras.map((t) => `<button class="chip" ${pressed(d.equipExtras.includes(t))} ${act('ob-toggle', { k: 'equipExtras', v: t })}>${esc(EQUIPMENT_TAGS[t])}</button>`).join('')}</div>` : ''}`;
  } else if (step === 4) {
    body = `
      <h1>¿Alguna zona delicada?</h1>
      <p class="lead">Filtro desde hoy los ejercicios que suelen cargarla y elijo variantes amables. Podrás cambiarlo cuando quieras.</p>
      <div class="chips">
        ${Object.entries(INJURY_ZONES).map(([k, v]) => `<button class="chip" ${pressed(d.injuries.includes(k))} ${act('ob-toggle', { k: 'injuries', v: k })}>${esc(v)}</button>`).join('')}
        <button class="chip" ${pressed(!d.injuries.length)} ${act('ob-clear-inj')}>Ninguna</button>
      </div>
      <div class="card" style="margin-top:20px">
        <div class="coach"><div class="dot">E</div><div>${esc(summaryText(d))}</div></div>
      </div>`;
  }

  return `<div class="ob">
    <div class="dots">${dots}</div>
    <div class="grow">${body}</div>
    <div class="actions">
      <button class="btn ghost" ${act('ob-back')}>Atrás</button>
      <button class="btn primary big" ${canNext ? '' : 'disabled'} ${act(last ? 'ob-finish' : 'ob-next')}>${last ? 'Crear mi plan' : 'Siguiente'}</button>
    </div>
  </div>`;
}

function summaryText(d) {
  return `${GOALS[d.goal] ?? ''}, ${d.days} días de ${d.minutes} minutos, ${EQUIP_BASES[d.equipBase]?.name.toLowerCase() ?? ''}${d.injuries.length ? `, cuidando ${d.injuries.map((z) => INJURY_ZONES[z].toLowerCase()).join(' y ')}` : ''}. Las primeras sesiones sirven para calibrar cargas: no hay que demostrar nada.`;
}

export function onboardingActions(app) {
  const d = () => app.ob.d;
  const order = () => (app.ob.mode === 'simple' ? SIMPLE_STEPS : [0, 1, 2, 3, 4]);
  return {
    'ob-num': ({ k, d: delta }) => {
      const lim = k === 'age' ? [14, 90] : [35, 200];
      d()[k] = Math.min(lim[1], Math.max(lim[0], Math.round((d()[k] + Number(delta)) * 2) / 2));
      app.render();
    },
    'ob-set': ({ k, v, n }) => { d()[k] = n ? Number(v) : v; if (k === 'equipBase') d().equipExtras = []; app.render(); },
    'ob-toggle': ({ k, v }) => {
      const arr = d()[k];
      const i = arr.indexOf(v);
      if (i >= 0) arr.splice(i, 1); else arr.push(v);
      app.render();
    },
    'ob-clear-inj': () => { d().injuries = []; app.render(); },
    'ob-name': (_, el) => { d().name = el.value.trim().slice(0, 30); },
    'ob-mode': ({ v }) => {
      const input = document.getElementById('ob-name');
      if (input) d().name = input.value.trim().slice(0, 30);
      if (!d().name) { document.getElementById('ob-name-hint').hidden = false; input?.focus(); return; }
      app.ob.mode = v;
      app.ob.step = v === 'simple' ? 's1' : 0;
      if (v === 'simple') Object.assign(d(), { level: 'novato', goal: 'hipertrofia', minutes: 45 });
      app.render(); window.scrollTo(0, 0);
    },
    'ob-next': () => { const o = order(); app.ob.step = o[o.indexOf(app.ob.step) + 1]; app.render(); window.scrollTo(0, 0); },
    'ob-back': () => { const o = order(); const i = o.indexOf(app.ob.step); app.ob.step = i <= 0 ? 'mode' : o[i - 1]; app.render(); window.scrollTo(0, 0); },
    'ob-finish': async () => {
      const profile = { ...d(), createdAt: app.state.profile?.createdAt ?? Date.now() };
      app.state.profile = profile;
      app.state.settings.mode = app.ob.mode;
      app.state.plan = generatePlan(profile);
      app.ob = null;
      app.ui.planReady = true;
      await app.save('profile', 'plan', 'settings');
      app.go('today');
    },
  };
}
