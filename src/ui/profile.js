// Vista "Perfil": datos del atleta, equipamiento, lesiones, ajustes y copia de seguridad.

import { esc, act, pressed, toast, askConfirm } from './dom.js';
import { LEVELS, GOALS, MINUTES, EQUIP_BASES, EQUIP_EXTRAS, validateImport, migrate } from '../core/schema.js';
import { EQUIPMENT_TAGS, INJURY_ZONES } from '../core/exercises.js';
import { generatePlan } from '../core/planner.js';
import { exportBackup } from '../data/store.js';

const PLAN_KEYS = ['level', 'goal', 'days', 'minutes', 'equipBase', 'equipExtras', 'injuries', 'age'];

export function renderProfile(app) {
  const p = app.ui.profileDraft ?? (app.ui.profileDraft = structuredClone(app.state.profile));
  const s = app.state.settings;
  const dirty = PLAN_KEYS.some((k) => JSON.stringify(p[k]) !== JSON.stringify(app.state.profile[k])) || p.bodyweight !== app.state.profile.bodyweight;
  const baseTags = new Set(EQUIP_BASES[p.equipBase]?.tags ?? []);
  const sets = app.state.sessions.reduce((a, x) => a + x.blocks.reduce((b, y) => b + y.sets.length, 0), 0);
  const storeName = { indexeddb: 'IndexedDB (base de datos indexada del navegador)', localstorage: 'localStorage (respaldo)', memoria: 'solo memoria: exporta antes de cerrar' }[app.store.kind];
  const chip = (k, v, label, num) => `<button class="chip" ${pressed(p[k] === v)} ${act('pf-set', { k, v, n: num ? 1 : '' })}>${esc(label)}</button>`;
  return `
    <div class="topbar"><div><h1>Perfil</h1><div class="sub">Tu memoria de atleta</div></div></div>
    <div class="card">
      <label class="field-label" for="pf-name" style="margin-top:0">Nombre</label>
      <input id="pf-name" class="input" data-input="pf-name" value="${esc(p.name ?? '')}" autocomplete="given-name" autocapitalize="words" maxlength="30" placeholder="Tu nombre">
      <div class="field-label">Edad</div>
      <div class="stepper two"><button ${act('pf-num', { k: 'age', d: -1 })} aria-label="Restar un año">−1</button><div class="val"><b class="num">${p.age}</b><small>años</small></div><button ${act('pf-num', { k: 'age', d: 1 })} aria-label="Sumar un año">+1</button></div>
      <div class="field-label">Peso corporal</div>
      <div class="stepper two"><button ${act('pf-num', { k: 'bodyweight', d: -0.5 })} aria-label="Restar medio kilo">−0,5</button><div class="val"><b class="num">${String(p.bodyweight).replace('.', ',')}</b><small>kg</small></div><button ${act('pf-num', { k: 'bodyweight', d: 0.5 })} aria-label="Sumar medio kilo">+0,5</button></div>
      <div class="field-label">Experiencia</div><div class="chips">${Object.entries(LEVELS).map(([k, v]) => chip('level', k, v.split(' (')[0])).join('')}</div>
      <div class="field-label">Objetivo</div><div class="chips">${Object.entries(GOALS).map(([k, v]) => chip('goal', k, v)).join('')}</div>
      <div class="field-label">Días por semana</div><div class="chips">${[2, 3, 4, 5, 6].map((n) => chip('days', n, String(n), true)).join('')}</div>
      <div class="field-label">Minutos por sesión</div><div class="chips">${MINUTES.map((n) => chip('minutes', n, n === 75 ? '75+' : String(n), true)).join('')}</div>
    </div>
    <h2>Equipamiento</h2>
    <div class="card">
      ${Object.entries(EQUIP_BASES).map(([k, v]) => `<button class="choice" ${pressed(p.equipBase === k)} ${act('pf-set', { k: 'equipBase', v: k })}><strong>${esc(v.name)}</strong></button>`).join('')}
      <div class="chips" style="margin-top:6px">${EQUIP_EXTRAS.filter((t) => !baseTags.has(t)).map((t) => `<button class="chip" ${pressed(p.equipExtras.includes(t))} ${act('pf-toggle', { k: 'equipExtras', v: t })}>${esc(EQUIPMENT_TAGS[t])}</button>`).join('')}</div>
    </div>
    <h2>Zonas sensibles</h2>
    <div class="card"><div class="chips">${Object.entries(INJURY_ZONES).map(([k, v]) => `<button class="chip" ${pressed(p.injuries.includes(k))} ${act('pf-toggle', { k: 'injuries', v: k })}>${esc(v)}</button>`).join('')}</div>
      <p class="small muted" style="margin:10px 0 0">Los ejercicios que suelen cargar estas zonas se filtran del plan.</p></div>
    ${dirty ? `<div class="card" style="border-color:var(--acc)"><p style="margin:0 0 10px">Has cambiado tu perfil. Para aplicarlo, regenero tu plan; tu historial y tus récords se conservan.</p>
      <div class="grid2"><button class="btn ghost" ${act('pf-cancel')}>Deshacer</button><button class="btn primary" ${act('pf-save')}>Guardar y adaptar</button></div></div>` : ''}

    <h2>Ajustes</h2>
    <div class="card">
      <div class="field-label">Nivel de detalle</div>
      <button class="choice" ${pressed(s.mode === 'simple')} ${act('set-mode', { v: 'simple' })}><strong>Sencillo</strong><span>Lenguaje normal: “Fácil · Bien · Al límite” y una sola pregunta antes de entrenar.</span></button>
      <button class="choice" ${pressed(s.mode !== 'simple')} ${act('set-mode', { v: 'avanzado' })}><strong>Avanzado</strong><span>RIR, e1RM por serie, readiness detallado y volumen por patrón.</span></button>
      <button class="choice" ${pressed(s.vibrate)} ${act('set-toggle', { k: 'vibrate' })}><strong>Vibración al terminar el descanso</strong></button>
      <button class="choice" ${pressed(s.sound)} ${act('set-toggle', { k: 'sound' })}><strong>Aviso sonoro suave</strong></button>
      <div class="field-label">Duración de los descansos</div>
      <div class="chips">${[[0.75, 'Más cortos'], [1, 'Recomendados'], [1.25, 'Más largos']].map(([v, l]) => `<button class="chip" ${pressed(s.restScale === v)} ${act('set-rest', { v })}>${l}</button>`).join('')}</div>
    </div>

    <h2>Copia de seguridad</h2>
    <div class="card">
      <p class="small muted" style="margin:0 0 10px">Guardado en ${esc(storeName)} · ${app.state.sessions.length} sesiones · ${sets} series. Funciona sin conexión.</p>
      <div class="grid2"><button class="btn" ${act('export')}>Exportar JSON</button><button class="btn" ${act('import-open')}>Importar JSON</button></div>
      <button class="btn ghost wide sm" style="margin-top:10px" ${act('export-copy')}>Copiar copia al portapapeles</button>
      <button class="btn danger wide" style="margin-top:10px" ${act('reset')}>Borrar todos los datos</button>
    </div>
    <p class="small muted" style="text-align:center">Entrena · los datos no salen de tu dispositivo.<br>Mapa muscular basado en react-body-highlighter (MIT).</p>`;
}

export function profileActions(app) {
  const d = () => app.ui.profileDraft;
  return {
    'pf-name': async (_, el) => {
      const v = el.value.trim().slice(0, 30);
      d().name = v; app.state.profile.name = v;
      await app.save('profile');
    },
    'pf-num': ({ k, d: delta }) => {
      const lim = k === 'age' ? [14, 90] : [35, 200];
      d()[k] = Math.min(lim[1], Math.max(lim[0], Math.round((d()[k] + Number(delta)) * 2) / 2));
      app.render();
    },
    'pf-set': ({ k, v, n }) => { d()[k] = n ? Number(v) : v; if (k === 'equipBase') d().equipExtras = []; app.render(); },
    'pf-toggle': ({ k, v }) => { const a = d()[k]; const i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v); app.render(); },
    'pf-cancel': () => { app.ui.profileDraft = null; app.render(); },
    'pf-save': async () => {
      const before = app.state.profile;
      const next = structuredClone(d());
      const replan = PLAN_KEYS.some((k) => JSON.stringify(next[k]) !== JSON.stringify(before[k]));
      app.state.profile = next;
      if (replan) app.state.plan = generatePlan(next);
      app.ui.profileDraft = null;
      await app.save('profile', 'plan');
      app.render();
      toast(replan ? 'Perfil guardado y plan adaptado' : 'Perfil guardado', 'ok', 2500);
    },
    'set-toggle': async ({ k }) => { app.state.settings[k] = !app.state.settings[k]; await app.save('settings'); app.render(); },
    'set-mode': async ({ v }) => { app.state.settings.mode = v; await app.save('settings'); app.render(); },
    'set-rest': async ({ v }) => { app.state.settings.restScale = Number(v); await app.save('settings'); app.render(); },
    'export': () => {
      const blob = new Blob([exportBackup(app.state)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `entrena-copia-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast('Copia exportada', 'ok', 2000);
    },
    'export-copy': async () => {
      try { await navigator.clipboard.writeText(exportBackup(app.state)); toast('Copia de seguridad copiada al portapapeles', 'ok', 2500); }
      catch { toast('No se pudo copiar en este navegador', 'warn', 3000); }
    },
    'import-open': () => document.getElementById('import-file').click(),
    'import-file': async (_, el) => {
      const file = el.files?.[0];
      el.value = '';
      if (!file) return;
      try {
        const obj = JSON.parse(await file.text());
        const err = validateImport(obj);
        if (err) return toast(err, 'warn', 5000);
        if (!(await askConfirm(`Se reemplazarán tus datos actuales por la copia (${obj.state.sessions.length} sesiones). ¿Continuar?`))) return;
        const st = migrate(obj.state);
        await app.store.replaceAll(st);
        app.replaceState(st);
        toast('Copia importada', 'ok', 2500);
      } catch {
        toast('No se pudo leer el archivo JSON.', 'warn', 4000);
      }
    },
    'reset': async () => {
      if (!(await askConfirm('Se borrarán perfil, plan e historial de este dispositivo. No se puede deshacer.', { ok: 'Borrar todo', danger: true }))) return;
      await app.store.clear();
      location.reload();
    },
  };
}

