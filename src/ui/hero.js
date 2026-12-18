// Modelo 3D persistente entre renderizados: la vista se re-pinta con innerHTML,
// pero el lienzo WebGL se conserva y se recoloca en su hueco (sin parpadeos ni
// recrear el contexto). Respaldo 2D si el dispositivo no tiene WebGL.

import { mountExercise3D, webglAvailable } from './anim3d.js';
import { mountExerciseAnimation } from './anim.js';

let cache = null; // { key, box, ctl }

export function attachHero(root, tags) {
  const slot = root.querySelector('[data-hero]');
  if (!slot) return;
  const exId = slot.dataset.hero;
  const compact = slot.dataset.compact === '1';
  const key = `${exId}|${compact}`;
  if (cache && cache.key === key && (cache.ctl.alive?.() ?? true)) {
    slot.replaceChildren(cache.box);
    return;
  }
  cache?.ctl?.stop?.();
  const box = document.createElement('div');
  box.className = 'hero-box';
  slot.replaceChildren(box);
  let ctl = null;
  if (webglAvailable()) ctl = mountExercise3D(box, exId, tags, { view: 'tres', autoRotate: !compact, compact });
  if (!ctl) ctl = { stop: mountExerciseAnimation(box, exId, tags) };
  cache = { key, box, ctl };
}
