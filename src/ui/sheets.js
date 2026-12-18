// Hojas compartidas: guía visual del ejercicio.

import { esc, act, fmtDate } from './dom.js';
import { EX_BY_ID, PATTERNS, EQUIPMENT_TAGS } from '../core/exercises.js';
import { mediaFor } from '../core/media.js';
import { isAvailable, isTimed } from '../core/engine.js';
import { fmtKg } from '../core/coach.js';
import { mountExerciseAnimation } from './anim.js';
import { mountExercise3D, webglAvailable } from './anim3d.js';
import { openFormCheck, formKindForExercise } from './camera.js';
import { ICON } from './dom.js';
import { contraZones, zoneNameLower } from '../core/zones.js';
import { muscleMapSvg, muscleNames } from './musclemap.js';

const eqText = (ex) => ex.eq.map((g) => g.map((t) => EQUIPMENT_TAGS[t]).join(' + ')).join(' o ');
const atHome = (ex) => ex.eq.some((g) => g.every((t) => ['bodyweight', 'dumbbell', 'band'].includes(t)));

export function guideSheet(app, exId) {
  const ex = EX_BY_ID[exId];
  const tags = app.tags();
  const media = mediaFor(ex, tags);
  const variants = [...new Set(ex.alts)].map((id) => EX_BY_ID[id]).filter(Boolean);
  const html = `
    <div class="row between"><div><span class="tag acc">${esc(PATTERNS[ex.pattern].name)}</span></div>
      <button class="btn sm ghost" ${act('sheet-close')} aria-label="Cerrar">Cerrar</button></div>
    <h2>${esc(ex.name)}</h2>
    <div class="guide-anim"><div id="anim-host"></div><div class="phase" id="anim-phase"></div>
      <div class="view-switch" role="group" aria-label="Vista">
        ${[['lado', 'Lado'], ['tres', '3/4'], ['frente', 'Frente'], ['2d', '2D']].map(([v, l]) => `<button data-view="${v}" aria-pressed="false">${l}</button>`).join('')}
      </div></div>
    <p class="small muted" style="margin:6px 0 0">Arrastra para girar el modelo. Los músculos que trabajan se iluminan.</p>
    ${formKindForExercise(exId) ? `<button class="btn ghost wide" style="margin-top:10px" id="guide-cam">${ICON.camera} Revisar mi técnica con la cámara</button>` : ''}
    <h3 style="margin-top:16px">Claves técnicas</h3>
    <ol class="cues">${ex.cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ol>
    <h3 style="margin-top:16px">Músculos que trabajan</h3>
    <div class="muscle-wrap">
      <div>${muscleMapSvg(media?.p ?? [], media?.s ?? [])}</div>
      <div class="mlist">
        <div style="margin-bottom:8px"><span class="sw" style="background:var(--coral)"></span><b>Principales</b><br>${esc(muscleNames(media?.p ?? []).join(', '))}</div>
        <div><span class="sw" style="background:var(--coral-dim)"></span><b>Secundarios</b><br>${esc(muscleNames(media?.s ?? []).join(', ') || '—')}</div>
      </div>
    </div>
    <p class="small muted" style="margin-top:12px"><b>Material:</b> ${esc(eqText(ex))}${contraZones(ex.id).length ? ` · Cuidado si tienes molestias en: ${esc(contraZones(ex.id).map(zoneNameLower).join(', '))}` : ''}</p>
    ${variants.length ? `<h3 style="margin-top:14px">Variantes equivalentes</h3>
      <div>${variants.map((v) => `<button class="list-item" ${act('guide', { id: v.id })}><div class="grow"><strong>${esc(v.name)}</strong><span>${atHome(v) ? 'Se puede hacer en casa · ' : ''}${isAvailable(v, tags, []) ? 'Disponible con tu material' : 'Requiere ' + esc(eqText(v))}</span></div><span class="chev">›</span></button>`).join('')}</div>` : ''}
    <h3 style="margin-top:14px">Tu historial</h3>
    <div id="hist" class="small muted">Cargando…</div>`;

  return {
    html,
    onMount(root) {
      const host = root.querySelector('#anim-host');
      const onPhase = (t) => { const p = root.querySelector('#anim-phase'); if (p) p.textContent = t; };
      let current = null;
      const can3d = webglAvailable();
      const show = (view) => {
        current?.stop?.();
        current = null;
        if (view !== '2d' && can3d) current = mountExercise3D(host, exId, tags, { onPhase, view });
        if (!current) { view = '2d'; current = { stop: mountExerciseAnimation(host, exId, tags, { onPhase }) }; }
        app.ui.animView = view;
        root.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
      };
      root.querySelectorAll('[data-view]').forEach((b) => {
        if (!can3d && b.dataset.view !== '2d') b.hidden = true;
        b.addEventListener('click', () => {
          const v = b.dataset.view;
          if (v !== '2d' && app.ui.animView !== '2d' && current?.setView) { current.setView(v); app.ui.animView = v; root.querySelectorAll('[data-view]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }
          else show(v);
        });
      });
      show(app.ui.animView ?? 'tres');
      root.querySelector('#guide-cam')?.addEventListener('click', () => openFormCheck(app, exId));
      const stop = () => current?.stop?.();
      // Consulta directa al índice [exerciseId, at] de IndexedDB.
      app.store.setsForExercise(exId, 24).then((rows) => {
        const h = root.querySelector('#hist');
        if (!h) return;
        const work = rows.filter((r) => !r.warmup);
        if (!work.length) { h.textContent = 'Aún no hay series registradas de este ejercicio.'; return; }
        h.classList.remove('muted');
        h.innerHTML = `<table class="data"><tr><th>Fecha</th><th>Serie</th><th>RIR</th><th>e1RM</th></tr>${work.slice(0, 12).map((r) => `
          <tr><td>${fmtDate(r.at)}</td><td class="num">${ex.load === 'time' ? '' : `${fmtKg(r.kg)} kg × `}${r.reps}${isTimed(ex) ? ' s' : ''}</td><td class="num">${r.rir >= 4 ? '4+' : r.rir}</td><td class="num">${r.e1rm ? fmtKg(r.e1rm) : '—'}</td></tr>`).join('')}</table>`;
      }).catch(() => {});
      return stop;
    },
  };
}
