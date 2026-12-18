// Modo serie: pantalla completa con el modelo 3D de fondo, cuenta atrás 3-2-1,
// "¡Empieza!" y cronómetro. Al terminar devuelve la duración de la serie.

import { esc } from './dom.js';
import { EX_BY_ID } from '../core/exercises.js';
import { isTimed } from '../core/engine.js';
import { mountExercise3D, webglAvailable } from './anim3d.js';
import { mountExerciseAnimation } from './anim.js';

const fmt = (ms) => {
  const s = Math.max(0, ms) / 1000;
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}<small>,${Math.floor((s * 10) % 10)}</small>`;
};

export function openSetMode(app, block, { onDone } = {}) {
  const ex = EX_BY_ID[block.exerciseId];
  const timed = isTimed(ex);
  const t = block.target;
  const host = document.getElementById('setmode');
  host.innerHTML = `<div class="setmode" role="dialog" aria-modal="true" aria-label="Serie en curso: ${esc(ex.name)}">
    <div class="sm-stage" id="sm-stage"></div>
    <div class="sm-top"><div><div class="sm-name">${esc(ex.name)}</div><div class="sm-target">${timed ? `Objetivo ${t.repMin}-${t.repMax} segundos` : `Objetivo ${t.reps} repeticiones`}</div></div>
      <button class="btn sm ghost" id="sm-cancel">Cancelar</button></div>
    <div class="sm-center" id="sm-center"><b id="sm-count">3</b></div>
    <div class="sm-bottom">
      <div class="sm-clock num" id="sm-clock">0:00<small>,0</small></div>
      <button class="btn primary big" id="sm-stop" disabled>Terminar serie</button>
    </div>
  </div>`;
  const stage = host.querySelector('#sm-stage');
  let ctl = null;
  if (webglAvailable()) ctl = mountExercise3D(stage, ex.id, app.tags(), { view: 'tres' });
  if (!ctl) ctl = { stop: mountExerciseAnimation(stage, ex.id, app.tags()) };

  const $count = host.querySelector('#sm-count');
  const $center = host.querySelector('#sm-center');
  const $clock = host.querySelector('#sm-clock');
  const $stop = host.querySelector('#sm-stop');
  let startAt = 0, raf = 0, timers = [], alive = true, warnedTop = false;

  const close = () => {
    alive = false;
    timers.forEach(clearTimeout); cancelAnimationFrame(raf);
    ctl?.stop?.();
    host.innerHTML = '';
  };

  // Cuenta atrás 3-2-1 y "¡Empieza!"
  [3, 2, 1].forEach((n, k) => timers.push(setTimeout(() => {
    if (!alive) return;
    $count.textContent = n; $count.className = 'pop';
    void $count.offsetWidth; $count.className = 'pop go';
    app.vibrate(30);
  }, k * 900)));
  timers.push(setTimeout(() => {
    if (!alive) return;
    $count.textContent = '¡Empieza!'; $count.className = 'pop go start';
    app.vibrate([60, 40, 60]);
    startAt = performance.now();
    $stop.disabled = false;
    timers.push(setTimeout(() => { if (alive) $center.classList.add('faded'); }, 900));
    const tick = () => {
      if (!alive) return;
      const ms = performance.now() - startAt;
      $clock.innerHTML = fmt(ms);
      if (timed && !warnedTop && ms / 1000 >= t.repMax) {
        warnedTop = true; app.vibrate([200, 100, 200]); $clock.classList.add('done');
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
  }, 2700));

  $stop.addEventListener('click', () => {
    const secs = Math.round((performance.now() - startAt) / 1000);
    close();
    onDone?.(secs);
  });
  host.querySelector('#sm-cancel').addEventListener('click', close);
}
