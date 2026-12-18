// Selector de zonas corporales agrupado (tren superior, tronco, tren inferior).
import { esc, act, pressed } from './dom.js';
import { ZONES, ZONE_GROUPS } from '../core/zones.js';

export function zoneChips(selected, action, data = {}) {
  return ZONE_GROUPS.map((g) => `<div class="zone-group"><div class="zone-title">${esc(g)}</div><div class="chips">${
    Object.entries(ZONES).filter(([, z]) => z.group === g).map(([k, z]) =>
      `<button class="chip" ${pressed(selected.includes(k))} ${act(action, { ...data, v: k })}>${esc(z.name)}</button>`).join('')
  }</div></div>`).join('');
}
