// Mapa muscular frontal y dorsal a partir de polígonos de anatomía real
// (react-body-highlighter, MIT). Principales en color intenso, secundarios suaves.

import { MUSCLES } from '../core/media.js';
import { ANTERIOR, POSTERIOR } from '../core/anatomy-data.js';

function regionClass(ids, primary, secondary) {
  if (!ids.length) return 'mm-base';
  if (ids.some((m) => primary.includes(m))) return 'mm-p';
  if (ids.some((m) => secondary.includes(m))) return 'mm-s';
  return 'mm-off';
}

function view(data, dx, label, primary, secondary) {
  const shapes = data.flatMap(({ m, pts }) => {
    const cls = regionClass(m, primary, secondary);
    return pts.map((p) => `<polygon class="${cls}" points="${p}"${m.length ? ` data-m="${m.join(' ')}"` : ''}/>`);
  });
  return `<g transform="translate(${dx},0)">${shapes.join('')}<text x="50" y="214" class="mm-label">${label}</text></g>`;
}

export function muscleMapSvg(primary = [], secondary = []) {
  return `<svg viewBox="-4 -2 218 222" class="muscle-svg" role="img" aria-label="Músculos implicados">${view(ANTERIOR, 0, 'Frente', primary, secondary)}${view(POSTERIOR, 110, 'Espalda', primary, secondary)}</svg>`;
}

export function muscleNames(list) {
  return list.map((m) => MUSCLES[m] ?? m);
}
