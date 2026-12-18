// Validación anatómica de todas las animaciones: recorre cada arquetipo
// fotograma a fotograma y comprueba rangos articulares y contactos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHETYPES, solve, poseAt, G, L } from '../src/ui/anim.js';
import { EXERCISES } from '../src/core/exercises.js';
import { MEDIA } from '../src/core/media.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const ang = (a, b) => (Math.atan2(cross(a, b), dot(a, b)) * 180) / Math.PI; // con signo, de a a b
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Rangos (grados). Flexión positiva.
export const LIMITS = {
  knee: [0, 150],       // la rodilla no hiperextiende ni pasa de ~150°
  elbow: [0, 155],    // incluye el rack frontal (flexión pasiva)
  hipFlex: [-35, 145],  // extensión de cadera ≤ 35°, flexión ≤ 145°
  shoulder: [-70, 190], // extensión ≤ 70°, flexión hasta por encima de la cabeza
  ankle: [-40, 70],     // dorsiflexión ≤ 40° (dedos apoyados), flexión plantar ≤ 70° (de rodillas, pasiva)
  reach: 3,             // px máximos entre objetivo y mano/pie (sin estirar huesos)
};

export function checkPose(pose) {
  const s = solve(pose);
  const errs = [];
  const torso = sub(s.sh, s.hip);
  const down = [-torso[0], -torso[1]];
  for (const [side, k, a, toe, target] of [['cerca', s.k1, s.a1, s.toe1, pose.foot], ['lejos', s.k2, s.a2, s.toe2, pose.foot2 ?? pose.foot]]) {
    const thigh = sub(k, s.hip), shin = sub(a, k);
    const knee = ang(thigh, shin);  // positivo = flexión anatómica
    if (knee < LIMITS.knee[0] - 1 || knee > LIMITS.knee[1]) errs.push(`rodilla ${side} ${knee.toFixed(0)}°`);
    const hip = -ang(down, thigh);
    if (knee < 20 && hip > 115) errs.push(`isquios: cadera ${hip.toFixed(0)}° con rodilla estirada`);
    if (hip < LIMITS.hipFlex[0] || hip > LIMITS.hipFlex[1]) errs.push(`cadera ${side} ${hip.toFixed(0)}°`);
    const foot = -ang([shin[1], -shin[0]], sub(toe, a)); // + = flexión plantar // 0 = pie perpendicular a la tibia, hacia delante
    if (foot < LIMITS.ankle[0] || foot > LIMITS.ankle[1]) errs.push(`tobillo ${side} ${foot.toFixed(0)}°`);
    if (target && dist(a, target) > LIMITS.reach) errs.push(`pie ${side} no llega (${dist(a, target).toFixed(1)} px)`);
    for (const [n, p] of [['tobillo', a], ['punta', toe], ['rodilla', k]]) if (p[1] > G + 2) errs.push(`${n} ${side} bajo el suelo`);
  }
  for (const [side, e, w, h, rel] of [['cerca', s.e1, s.w1, pose.hand, pose.handRel], ['lejos', s.e2, s.w2, pose.hand2 ?? pose.hand, pose.handRel2 ?? pose.handRel]]) {
    const ua = sub(e, s.sh), fa = sub(w, e);
    const elbow = -ang(ua, fa);
    if (elbow < LIMITS.elbow[0] - 1 || elbow > LIMITS.elbow[1]) errs.push(`codo ${side} ${elbow.toFixed(0)}°`);
    const sh = -ang(down, ua);
    if (sh < LIMITS.shoulder[0] || sh > LIMITS.shoulder[1]) errs.push(`hombro ${side} ${sh.toFixed(0)}°`);
    const target = rel ? [s.sh[0] + rel[0], s.sh[1] + rel[1]] : h;
    if (target && dist(w, target) > LIMITS.reach) errs.push(`mano ${side} no llega (${dist(w, target).toFixed(1)} px)`);
    if (w[1] > G + 2 || e[1] > G + 2) errs.push(`brazo ${side} bajo el suelo`);
  }
  if (s.head[1] + L.head > G + 2) errs.push('cabeza bajo el suelo');
  return errs;
}

test('todas las animaciones respetan la anatomía en cada fotograma', () => {
  const failures = [];
  for (const [name, arch] of Object.entries(ARCHETYPES)) {
    for (let i = 0; i <= 40; i++) {
      const k = i / 40;
      const errs = checkPose(poseAt(arch, k));
      if (errs.length) { failures.push(`${name} @${k.toFixed(2)}: ${errs.join(', ')}`); break; }
    }
  }
  assert.deepEqual(failures, []);
});

test('cada ejercicio tiene animación y músculos', () => {
  for (const ex of EXERCISES) {
    const m = MEDIA[ex.id];
    assert.ok(m, `${ex.id} sin media`);
    assert.ok(ARCHETYPES[m.anim], `${ex.id}: arquetipo ${m.anim} no existe`);
    assert.ok(m.p.length >= 1, `${ex.id} sin músculos principales`);
  }
});
