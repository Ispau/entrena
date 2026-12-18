// Motor de animación de ejercicios en SVG con cinemática inversa de 2 huesos.
// Cada arquetipo define poses clave por posición de cadera, ángulo del tronco
// y objetivos de pies y manos; codos y rodillas se resuelven solos.
// Vista lateral, la figura mira a la derecha. Suelo en y = 165.

import { EX_BY_ID } from '../core/exercises.js';
import { mediaFor } from '../core/media.js';

export const G = 165;
export const L = { torso: 50, neck: 7, head: 9, thigh: 40, shin: 40, foot: 12, ua: 28, fa: 26 };
const rad = (d) => (d * Math.PI) / 180;
const dir = (a) => [Math.sin(rad(a)), Math.cos(rad(a))];
const add = (p, v, k = 1) => [p[0] + v[0] * k, p[1] + v[1] * k];

// IK de 2 huesos con restricción anatómica. Hay dos soluciones (articulación a
// un lado u otro); se elige la que respeta el sentido de flexión humano:
//   rodilla: cross(muslo, tibia) ≥ 0 · codo: cross(brazo, antebrazo) ≤ 0
// (el producto cruzado no cambia al rotar la figura, así que vale de pie,
// tumbado boca arriba o boca abajo). La figura siempre mira a la derecha.
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];

export function ik(root, target, a, b, wantSign) {
  let dx = target[0] - root[0], dy = target[1] - root[1];
  let d = Math.hypot(dx, dy) || 0.001;
  const max = a + b - 0.01, min = Math.abs(a - b) + 0.01;
  if (d > max) { dx *= max / d; dy *= max / d; d = max; }
  if (d < min) { dx *= min / d; dy *= min / d; d = min; }
  const cosA = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d)));
  const ux = dx / d, uy = dy / d;
  const end = [root[0] + dx, root[1] + dy];
  let best = null;
  for (const sgn of [1, -1]) {
    const al = Math.acos(cosA) * sgn;
    const joint = [root[0] + (ux * Math.cos(al) - uy * Math.sin(al)) * a, root[1] + (ux * Math.sin(al) + uy * Math.cos(al)) * a];
    const c = cross(sub(joint, root), sub(end, joint));
    if (!best || c * wantSign > best.c * wantSign) best = { joint, c };
  }
  return [best.joint, end];
}

// Pie: plano y hacia delante si el tobillo está en el suelo; si no, perpendicular
// a la tibia (lado frontal) girado `ankle` grados de flexión plantar.
function footTip(knee, ankle, plantar, flat) {
  if (flat && ankle[1] >= G - 6) return [ankle[0] + L.foot, G];
  const sx = ankle[0] - knee[0], sy = ankle[1] - knee[1];
  const d = Math.hypot(sx, sy) || 1;
  let fx = sy / d, fy = -sx / d; // frontal de la tibia
  const r = (plantar * Math.PI) / 180; // flexión plantar: gira hacia la prolongación de la tibia
  const tx = sx / d, ty = sy / d;
  const x = fx * Math.cos(r) - tx * Math.sin(r), y = fy * Math.cos(r) - ty * Math.sin(r);
  let tip = [ankle[0] + x * L.foot, ankle[1] + y * L.foot];
  // La punta nunca atraviesa el suelo: se apoya girando el pie.
  if (tip[1] > G) {
    const dy = G - ankle[1];
    const dx = Math.sqrt(Math.max(0, L.foot * L.foot - dy * dy)) * Math.sign(x || 1);
    tip = [ankle[0] + dx, G];
  }
  return tip;
}

// Pose → puntos del esqueleto.
export function solve(p) {
  const hip = p.hip;
  const sh = add(hip, dir(p.t), L.torso);
  const head = add(sh, dir(p.t + (p.neck ?? 0)), L.neck + L.head);
  const hand = (h, rel) => (rel ? [sh[0] + rel[0], sh[1] + rel[1]] : h);
  const h1 = hand(p.hand, p.handRel) ?? add(sh, [0, 1], 52);
  const h2 = hand(p.hand2, p.handRel2) ?? h1;
  const [e1, w1] = ik(sh, h1, L.ua, L.fa, -1);
  const [e2, w2] = ik(sh, h2, L.ua, L.fa, -1);
  const f1 = p.foot ?? [hip[0], G];
  const f2 = p.foot2 ?? f1;
  const [k1, a1] = ik(hip, f1, L.thigh, L.shin, 1);
  const [k2, a2] = ik(hip, f2, L.thigh, L.shin, 1);
  const toe1 = footTip(k1, a1, p.ankle ?? 0, p.flat ?? true);
  const toe2 = footTip(k2, a2, p.ankle2 ?? p.ankle ?? 0, p.flat2 ?? p.flat ?? true);
  return { hip, sh, head, e1, w1, e2, w2, k1, a1, k2, a2, toe1, toe2 };
}

// Interpolación numérica recursiva entre dos poses.
export function lerpPose(a, b, k) {
  // Si un fotograma usa mano relativa al hombro y el otro absoluta, se pasan ambos a absolutas.
  [a, b] = harmonizeHands(a, b);
  const out = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const va = a[key] ?? b[key], vb = b[key] ?? a[key];
    if (Array.isArray(va)) out[key] = va.map((v, i) => v + (vb[i] - v) * k);
    else if (typeof va === 'number') out[key] = va + (vb - va) * k;
    else out[key] = k < 0.5 ? va : vb;
  }
  return out;
}

const shoulderOf = (p) => add(p.hip, dir(p.t), L.torso);
function absHand(p, abs, rel) {
  if (p[rel]) { const sh = shoulderOf(p); return [sh[0] + p[rel][0], sh[1] + p[rel][1]]; }
  return p[abs] ?? null;
}
function harmonizeHands(a, b) {
  for (const [abs, rel] of [['hand', 'handRel'], ['hand2', 'handRel2']]) {
    const relA = !!a[rel], relB = !!b[rel], absA = !!a[abs], absB = !!b[abs];
    if ((relA || absA) && (relB || absB) && relA !== relB) {
      const ha = absHand(a, abs, rel), hb = absHand(b, abs, rel);
      a = { ...a, [abs]: ha }; b = { ...b, [abs]: hb };
      delete a[rel]; delete b[rel];
    }
  }
  return [a, b];
}

const ease = (x) => 0.5 - Math.cos(Math.PI * x) / 2;

// Pose en k ∈ [0,1] recorriendo todos los fotogramas clave (2 o más).
export function poseAt(arch, k) {
  const f = arch.frames;
  const n = f.length - 1;
  const x = Math.min(0.999999, Math.max(0, k)) * n;
  const i = Math.floor(x);
  return lerpPose(f[i], f[i + 1] ?? f[i], ease(x - i));
}

// ── Arquetipos ──────────────────────────────────────────────────────
// frames: [A, B]  ms: [A→B, B→A]  phases: textos de cada tramo  load: dónde va la carga
const HANG = [2, 52];
const STAND = { hip: [118, 86], t: 180, foot: [122, G], handRel: HANG };

const bench = (x1, x2, y) => ({ type: 'rect', x: x1, y, w: x2 - x1, h: G - y, cls: 'prop' });
const line = (x1, y1, x2, y2, w = 4) => ({ type: 'line', x1, y1, x2, y2, w, cls: 'prop' });

export const ARCHETYPES = {
  squat: { load: 'back', ms: [1900, 1100], phases: ['Baja controlado', 'Sube empujando el suelo'],
    frames: [{ hip: [116, 86], t: 177, foot: [122, G], handRel: [2, 18] },
             { hip: [92, 122], t: 143, foot: [122, G], handRel: [2, 18] }] },
  front_squat: { load: 'front', ms: [1900, 1100], phases: ['Baja con el torso vertical', 'Sube con codos altos'],
    frames: [{ hip: [118, 86], t: 178, foot: [122, G], handRel: [12, 2] },
             { hip: [97, 124], t: 160, foot: [122, G], handRel: [12, 2] }] },
  goblet_squat: { load: 'hands', ms: [1900, 1100], phases: ['Baja entre las rodillas', 'Sube firme'],
    frames: [{ hip: [118, 86], t: 178, foot: [122, G], handRel: [14, 16] },
             { hip: [97, 126], t: 155, foot: [122, G], handRel: [14, 16] }] },
  box_squat: { load: 'back', ms: [1900, 1100], phases: ['Siéntate atrás al cajón', 'Sube sin rebotar'],
    props: [bench(58, 92, 128)],
    frames: [{ hip: [116, 86], t: 177, foot: [124, G], handRel: [2, 18] },
             { hip: [88, 120], t: 140, foot: [124, G], handRel: [2, 18] }] },
  squat_bw: { load: 'none', ms: [3000, 1000], phases: ['Baja en 3 segundos', 'Pausa y sube'],
    frames: [{ hip: [118, 86], t: 178, foot: [122, G], handRel: [50, 6] },
             { hip: [94, 124], t: 148, foot: [122, G], handRel: [50, 6] }] },
  leg_press: { load: 'none', ms: [1800, 1100], phases: ['Flexiona con la lumbar apoyada', 'Empuja sin bloquear'],
    props: [line(60, 150, 104, 148, 6), line(66, 86, 88, 142, 6), line(88, 150, 88, G, 4), { type: 'sled', at: 'foot' }],
    frames: [{ hip: [92, 140], t: -122, foot: [124, 100], hand: [96, 136], flat: false },
             { hip: [92, 140], t: -122, foot: [150, 82], hand: [96, 136], flat: false }] },

  deadlift: { load: 'hands', plateFloor: true, ms: [1300, 1700], phases: ['Empuja el suelo', 'Baja con control'],
    frames: [{ hip: [93, 112], t: 112, foot: [122, G], handRel: [-2, 52] },
             { hip: [97, 102], t: 124, foot: [122, G], handRel: [-1, 52] },
             { hip: [118, 86], t: 180, foot: [122, G], handRel: [3, 52] }] },
  rdl: { load: 'hands', ms: [1900, 1100], phases: ['Cadera atrás', 'Aprieta glúteos y sube'],
    frames: [{ ...STAND, foot: [122, G], handRel: [4, 52] },
             { hip: [100, 90], t: 108, foot: [122, G], handRel: [2, 52] }] },
  single_leg_rdl: { load: 'hands', ms: [1900, 1200], phases: ['Bisagra a una pierna', 'Vuelve en bloque'],
    frames: [{ ...STAND, foot: [122, G], foot2: [116, G], handRel: [4, 52] },
             { hip: [104, 90], t: 105, foot: [122, G], foot2: [28, 112], handRel: [2, 52] }] },
  swing: { load: 'hands', ms: [550, 550], phases: ['Bisagra explosiva', 'La cadera manda'],
    frames: [{ hip: [98, 92], t: 120, foot: [122, G], handRel: [-26, 44] },
             { ...STAND, handRel: [46, 4] }] },
  hip_thrust: { load: 'hips', ms: [1000, 1500], phases: ['Extiende la cadera', 'Baja controlado'],
    props: [bench(40, 86, 120)],
    frames: [{ hip: [122, 150], t: -131, foot: [152, G], handRel: [20, 10] },
             { hip: [134, 112], t: -91, foot: [152, G], handRel: [24, -4] }] },
  glute_bridge: { load: 'none', ms: [1000, 1500], phases: ['Sube por glúteo', 'Baja lento'],
    frames: [{ hip: [118, 155], t: -90, foot: [150, G], handRel: [53, 3] },
             { hip: [120, 132], t: -66, neck: -24, foot: [150, G], handRel: [52, 4] }] },
  back_ext: { load: 'none', ms: [1500, 1200], phases: ['Pivota en la cadera', 'Sube hasta la línea recta'],
    props: [line(66, 150, 104, 112, 7), line(54, 160, 66, 150, 5)],
    frames: [{ hip: [108, 108], t: 74, foot: [64, 152], handRel: [14, 16], flat: false },
             { hip: [108, 108], t: 132, foot: [64, 152], handRel: [14, 16], flat: false }] },
  leg_curl: { load: 'none', ms: [1100, 1800], phases: ['Flexiona completo', 'Baja en 3 segundos'],
    props: [bench(40, 178, 126), { type: 'pad', at: 'ankle' }],
    frames: [{ hip: [114, 120], t: 90, foot: [36, 120], hand: [178, 128] },
             { hip: [114, 120], t: 90, foot: [80, 82], hand: [178, 128] }] },

  lunge: { load: 'hands', ms: [1600, 1100], phases: ['Paso atrás y baja', 'Vuelve con la pierna de delante'],
    frames: [{ ...STAND, foot: [124, G], foot2: [116, G], flat2: true, handRel: [2, 52] },
             { hip: [104, 124], t: 176, foot: [134, G], foot2: [70, G - 9], flat2: false, ankle2: 25, handRel: [2, 52] }] },
  split_squat: { load: 'hands', ms: [1600, 1100], phases: ['Baja vertical', 'Empuja con el pie delantero'],
    props: [bench(26, 66, 126)],
    frames: [{ hip: [108, 92], t: 176, foot: [136, G], foot2: [56, 123], handRel: [2, 52] },
             { hip: [104, 124], t: 172, foot: [136, G], foot2: [56, 123], handRel: [2, 52] }] },
  step_up: { load: 'hands', ms: [1100, 1600], phases: ['Sube con la pierna de arriba', 'Baja lento'],
    props: [bench(118, 168, 124)],
    frames: [{ hip: [110, 98], t: 170, foot: [142, 124], foot2: [98, G], handRel: [2, 52] },
             { hip: [140, 46], t: 178, foot: [142, 124], foot2: [128, 104], handRel: [2, 52] }] },

  bench_press: { load: 'hands', ms: [1800, 1000], phases: ['Baja al esternón', 'Empuja arriba'],
    props: [bench(72, 166, 118)],
    frames: [{ hip: [150, 112], t: -90, foot: [186, G], hand: [100, 58] },
             { hip: [150, 112], t: -90, foot: [186, G], hand: [110, 102] }] },
  incline_press: { load: 'hands', ms: [1800, 1000], phases: ['Baja controlado', 'Empuja hacia arriba'],
    props: [line(92, 84, 150, 122, 8), bench(120, 168, 122)],
    frames: [{ hip: [150, 116], t: -126, foot: [184, G], hand: [110, 34] },
             { hip: [150, 116], t: -126, foot: [184, G], hand: [122, 84] }] },
  floor_press: { load: 'hands', ms: [1800, 1000], phases: ['Codo al suelo y pausa', 'Empuja'],
    frames: [{ hip: [146, 155], t: -90, foot: [180, G], hand: [96, 102] },
             { hip: [146, 155], t: -90, foot: [180, G], hand: [104, 132] }] },
  chest_press: { load: 'none', ms: [1600, 1000], phases: ['Vuelve controlado', 'Empuja'],
    props: [line(84, 30, 90, 124, 7), bench(78, 128, 124), { type: 'handle', at: 'hand' }],
    frames: [{ hip: [100, 120], t: 178, foot: [128, G], hand: [154, 72] },
             { hip: [100, 120], t: 178, foot: [128, G], hand: [126, 76] }] },
  pushup: { load: 'none', ms: [1700, 1000], phases: ['Pecho al suelo', 'Empuja en bloque'],
    frames: [{ hip: [114, 128], t: 112, foot: [44, G - 10], hand: [160, G - 2] },
             { hip: [120, 147], t: 99, foot: [42, G - 10], hand: [160, G - 2] }] },
  pike: { load: 'none', ms: [1700, 1000], phases: ['Cabeza hacia el suelo', 'Empuja arriba'],
    frames: [{ hip: [110, 88], t: 61, foot: [74, G - 11], hand: [154, G - 2] },
             { hip: [112, 102], t: 50, foot: [74, G - 11], hand: [154, G - 2] }] },
  dips: { load: 'none', ms: [1700, 1000], phases: ['Baja con el torso inclinado', 'Empuja hasta bloquear'],
    props: [line(80, 82, 160, 82, 5), line(150, 82, 150, G, 3)],
    frames: [{ hip: [114, 80], t: 176, foot: [96, 134], hand: [120, 82] },
             { hip: [108, 106], t: 162, foot: [92, 148], hand: [126, 82] }] },

  ohp: { load: 'hands', ms: [1000, 1600], phases: ['Empuja por encima de la cabeza', 'Baja a la barbilla'],
    frames: [{ ...STAND, handRel: [14, 5] },
             { ...STAND, handRel: [3, -54] }] },
  landmine: { load: 'landmine', ms: [1000, 1500], phases: ['Empuja en arco', 'Vuelve al hombro'],
    frames: [{ hip: [112, 88], t: 172, foot: [126, G], foot2: [96, G], handRel: [12, 4] },
             { hip: [116, 88], t: 168, foot: [126, G], foot2: [96, G], handRel: [44, -34] }] },
  lateral_raise: { load: 'hands', ms: [1000, 2200], phases: ['Sube hasta los hombros', 'Baja en 2-3 s'],
    frames: [{ ...STAND, handRel: [6, 52] }, { ...STAND, handRel: [46, 6] }] },

  row_bent: { load: 'hands', ms: [1000, 1500], phases: ['Codos hacia la cadera', 'Estira sin mover el torso'],
    frames: [{ hip: [98, 92], t: 112, foot: [124, G], handRel: [2, 52] },
             { hip: [98, 92], t: 112, foot: [124, G], handRel: [-16, 24] }] },
  row_supported: { load: 'hands', ms: [1000, 1500], phases: ['Junta escápulas', 'Estira abajo'],
    props: [line(92, 120, 146, 74, 8), line(110, 112, 110, G, 4)],
    frames: [{ hip: [96, 104], t: 132, foot: [98, G], handRel: [2, 52] },
             { hip: [96, 104], t: 132, foot: [98, G], handRel: [-18, 22] }] },
  row_seated: { load: 'cable', anchor: [214, 126], ms: [1000, 1500], phases: ['Tira hacia el ombligo', 'Deja salir las escápulas'],
    props: [bench(60, 112, 140), line(168, 150, 176, 118, 5)],
    frames: [{ hip: [90, 134], t: 172, foot: [168, 140], hand: [150, 96] },
             { hip: [90, 134], t: 176, foot: [168, 140], hand: [116, 100] }] },
  face_pull: { load: 'cable', anchor: [214, 22], ms: [1000, 1500], phases: ['Tira hacia la frente', 'Vuelve controlado'],
    frames: [{ ...STAND, hand: [170, 30] }, { ...STAND, handRel: [16, -12] }] },
  inverted_row: { load: 'none', ms: [1000, 1500], phases: ['Pecho a la barra', 'Baja con el cuerpo recto'],
    props: [{ type: 'bar', x: 88, y: 94 }, line(52, 94, 52, G, 4)],
    frames: [{ hip: [140, 154], t: -97, foot: [220, G - 7], flat: false, hand: [88, 94] },
             { hip: [138, 130], t: -116, foot: [214, G - 7], flat: false, hand: [88, 94] }] },

  pullup: { load: 'none', ms: [1200, 1700], phases: ['Codos al bolsillo', 'Baja completo'],
    props: [{ type: 'bar', x: 124, y: -22 }, line(60, -22, 190, -22, 4)],
    frames: [{ hip: [120, 82], t: 178, foot: [110, 156], hand: [124, -22] },
             { hip: [116, 52], t: 174, foot: [104, 126], hand: [124, -22] }] },
  pulldown: { load: 'cable', anchor: [122, -38], ms: [1100, 1600], phases: ['Barra a la clavícula', 'Sube estirando dorsales'],
    props: [bench(76, 124, 124), line(118, 104, 150, 104, 6)],
    frames: [{ hip: [100, 120], t: 172, foot: [134, G], hand: [118, 18] },
             { hip: [100, 120], t: 168, foot: [134, G], handRel: [12, -2] }] },
  pulldown_kneel: { load: 'cable', anchor: [130, -38], ms: [1100, 1600], phases: ['Codos a las costillas', 'Estira arriba'],
    frames: [{ hip: [104, 120], t: 176, foot: [64, 160], flat: false, ankle: 65, hand: [118, 18] },
             { hip: [104, 120], t: 172, foot: [64, 160], flat: false, ankle: 65, handRel: [12, -2] }] },
  pullover: { load: 'hands', ms: [1800, 1200], phases: ['Baja detrás de la cabeza', 'Tira con los dorsales'],
    props: [bench(72, 166, 118)],
    frames: [{ hip: [150, 112], t: -90, foot: [186, G], hand: [104, 58] },
             { hip: [150, 112], t: -90, foot: [186, G], hand: [54, 104] }] },

  plank: { load: 'none', ms: [1800, 1800], phases: ['Aprieta glúteo y abdomen', 'Respira sin perder la línea'],
    frames: [{ hip: [104, 142], t: 100, foot: [28, G - 10], hand: [172, 162] },
             { hip: [104, 144], t: 100.5, foot: [28, G - 10], hand: [172, 162] }] },
  side_plank: { load: 'none', ms: [1400, 1400], phases: ['Cadera arriba', 'Mantén la línea'],
    frames: [{ hip: [106, 140], t: 104, foot: [30, G - 10], hand: [172, 162], handRel2: [-48, 14] },
             { hip: [106, 132], t: 108, foot: [30, G - 10], hand: [172, 162], handRel2: [-48, 12] }] },
  dead_bug: { load: 'none', ms: [1600, 1600], phases: ['Extiende brazo y pierna contrarios', 'Vuelve sin despegar la lumbar'],
    frames: [{ hip: [140, 155], t: -90, foot: [176, 118], foot2: [176, 118], hand: [92, 102], hand2: [92, 102], flat: false },
             { hip: [140, 155], t: -90, foot: [176, 118], foot2: [214, 148], hand: [42, 148], hand2: [92, 102], flat: false }] },
  pallof: { load: 'cable', anchor: [26, 70], ms: [1100, 1600], phases: ['Empuja sin girar', 'Pausa y vuelve'],
    frames: [{ ...STAND, foot: [126, G], foot2: [112, G], handRel: [10, 24] },
             { ...STAND, foot: [126, G], foot2: [112, G], handRel: [50, 22] }] },
  ab_wheel: { load: 'wheel', ms: [1800, 1300], phases: ['Rueda adelante sin arquear', 'Vuelve con el abdomen'],
    frames: [{ hip: [86, 118], t: 105, foot: [50, 158], flat: false, ankle: 65, hand: [138, 156] },
             { hip: [116, 130], t: 95, foot: [50, 158], flat: false, ankle: 65, hand: [196, 156] }] },

  carry: { load: 'both_hands', ms: [500, 500], phases: ['Pasos cortos', 'Tronco rígido'], walk: true,
    frames: [{ hip: [118, 88], t: 180, foot: [136, G], foot2: [100, G], handRel: [2, 52] },
             { hip: [118, 88], t: 180, foot: [100, G], foot2: [136, G], handRel: [2, 52] }] },
  carry_one: { load: 'hands', ms: [500, 500], phases: ['No te inclines', 'Camina normal'], walk: true,
    frames: [{ hip: [118, 88], t: 180, foot: [136, G], foot2: [100, G], handRel: [2, 52], handRel2: [6, 50] },
             { hip: [118, 88], t: 180, foot: [100, G], foot2: [136, G], handRel: [2, 52], handRel2: [-2, 50] }] },
  carry_goblet: { load: 'hands', ms: [500, 500], phases: ['Peso pegado al pecho', 'Costillas abajo'], walk: true,
    frames: [{ hip: [118, 88], t: 180, foot: [136, G], foot2: [100, G], handRel: [14, 18] },
             { hip: [118, 88], t: 180, foot: [100, G], foot2: [136, G], handRel: [14, 18] }] },
  bear_crawl: { load: 'none', ms: [600, 600], phases: ['Mano y pie contrarios', 'Espalda plana'],
    frames: [{ hip: [88, 118], t: 92, foot: [46, G - 11], foot2: [60, G - 11], flat: false, hand: [146, G - 2], hand2: [130, G - 2] },
             { hip: [92, 118], t: 92, foot: [60, G - 11], foot2: [46, G - 11], flat: false, hand: [130, G - 2], hand2: [146, G - 2] }] },
};

// ── Render ──────────────────────────────────────────────────────────
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};

function drawProps(g, arch) {
  g.appendChild(el('line', { x1: 0, y1: G + 1.5, x2: 240, y2: G + 1.5, class: 'a-floor' }));
  for (const p of arch.props ?? []) {
    if (p.type === 'rect') g.appendChild(el('rect', { x: p.x, y: p.y, width: p.w, height: p.h, rx: 3, class: 'a-prop' }));
    if (p.type === 'line') g.appendChild(el('line', { x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y2, 'stroke-width': p.w, class: 'a-prop-line' }));
    if (p.type === 'bar') g.appendChild(el('circle', { cx: p.x, cy: p.y, r: 3.5, class: 'a-bar' }));
  }
}

function drawLoad(g, arch, impl, s, frame) {
  const at = arch.load;
  if (at === 'wheel') { g.appendChild(el('circle', { cx: s.w1[0], cy: s.w1[1] + 1, r: 8, class: 'a-plate' })); return; }
  if (impl === 'none' || impl === 'machine' || at === 'none') return;
  const plate = (p) => {
    g.appendChild(el('circle', { cx: p[0], cy: p[1], r: 14, class: 'a-plate' }));
    g.appendChild(el('circle', { cx: p[0], cy: p[1], r: 3, class: 'a-hub' }));
  };
  const dumbbell = (p) => {
    g.appendChild(el('rect', { x: p[0] - 7, y: p[1] - 4, width: 14, height: 8, rx: 3, class: 'a-db' }));
  };
  const kb = (p) => {
    g.appendChild(el('circle', { cx: p[0], cy: p[1] + 8, r: 7.5, class: 'a-db' }));
    g.appendChild(el('path', { d: `M${p[0] - 4},${p[1] + 3} Q${p[0]},${p[1] - 5} ${p[0] + 4},${p[1] + 3}`, class: 'a-kb-handle' }));
  };
  const anchorLine = (from, band) => {
    const a = arch.anchor ?? [220, 60];
    g.appendChild(el('line', { x1: a[0], y1: a[1], x2: from[0], y2: from[1], class: band ? 'a-band' : 'a-cable' }));
    g.appendChild(el('circle', { cx: a[0], cy: a[1], r: 4, class: 'a-anchor' }));
  };
  const at1 = s.w1;
  if (at === 'cable' || impl === 'cable' || impl === 'band') {
    if (at === 'cable' || ['row_seated', 'face_pull', 'pallof', 'pulldown', 'pulldown_kneel'].includes(arch.key)) {
      anchorLine(at1, impl === 'band');
      g.appendChild(el('rect', { x: at1[0] - 5, y: at1[1] - 2, width: 10, height: 4, rx: 2, class: 'a-db' }));
      return;
    }
    if (impl === 'band') { // banda de asistencia (dominadas) o elevaciones con banda
      const a = arch.key === 'pullup' ? [124, -22] : [s.a1[0] + 4, G];
      g.appendChild(el('line', { x1: a[0], y1: a[1], x2: s.k1[0], y2: s.k1[1], class: 'a-band' }));
      return;
    }
  }
  if (at === 'back') return plate([s.sh[0] - 3, s.sh[1] - 5]);
  if (at === 'front') return plate([s.sh[0] + 9, s.sh[1] - 1]);
  if (at === 'hips') return plate([s.hip[0] + 2, s.hip[1] - 12]);
  if (at === 'landmine') {
    g.appendChild(el('line', { x1: 20, y1: G, x2: at1[0], y2: at1[1], class: 'a-bar-line' }));
    g.appendChild(el('circle', { cx: at1[0] - 10, cy: at1[1] + 8, r: 10, class: 'a-plate' }));
    return;
  }
  if (at === 'wheel') {
    g.appendChild(el('circle', { cx: at1[0], cy: at1[1] + 1, r: 8, class: 'a-plate' }));
    return;
  }
  const put = impl === 'barbell' ? plate : impl === 'kettlebell' ? kb : dumbbell;
  if (impl === 'barbell') return put(at1);
  put(at1);
  if (at === 'both_hands') put(s.w2);
  void frame;
}

// ── Cuerpo con volumen anatómico ─────────────────────────────────────
// Cada segmento se dibuja como un contorno con anchura variable delante y
// detrás (perfil de vista lateral). Los músculos se pintan sobre su mitad.
//   frontal anatómico: torso → (-uy, ux) · extremidades → (uy, -ux)
export const PROFILE = {
  torso:  { t: [0, 0.18, 0.4, 0.72, 0.9, 1], f: [7, 6.5, 6.2, 9.5, 8, 5.5], b: [9.5, 8.5, 6.2, 8, 8, 6] },
  thigh:  { t: [0, 0.45, 1], f: [7.5, 6.5, 4.6], b: [8, 6, 4.4] },
  shin:   { t: [0, 0.3, 1], f: [4.4, 4.2, 2.8], b: [4.6, 6, 2.6] },
  ua:     { t: [0, 0.5, 1], f: [5, 4.6, 3.4], b: [5.2, 5, 3.4] },
  fa:     { t: [0, 0.35, 1], f: [3.6, 3.9, 2.5], b: [3.6, 3.6, 2.5] },
  foot:   { t: [0, 1], f: [3.2, 2], b: [3.2, 2] },
};

// Músculo → [segmento, lado (1 delante · -1 detrás · 0 ambos), t0, t1]
export const ON_BODY = {
  pecho: ['torso', 1, 0.58, 0.92], abdomen: ['torso', 1, 0.16, 0.58], oblicuos: ['torso', 1, 0.2, 0.52],
  erectores: ['torso', -1, 0.12, 0.55], dorsal: ['torso', -1, 0.45, 0.84], espalda_media: ['torso', -1, 0.62, 0.9],
  trapecio: ['torso', -1, 0.86, 1], gluteo: ['torso', -1, 0, 0.2],
  cuadriceps: ['thigh', 1, 0.06, 0.9], isquios: ['thigh', -1, 0.1, 0.9], aductores: ['thigh', -1, 0.08, 0.5],
  gemelos: ['shin', -1, 0.08, 0.55], biceps: ['ua', 1, 0.15, 0.88], triceps: ['ua', -1, 0.12, 0.88],
  antebrazo: ['fa', 0, 0.05, 0.75],
};

export const interp = (ts, vs, t) => {
  for (let i = 1; i < ts.length; i++) if (t <= ts[i]) {
    const k = (t - ts[i - 1]) / (ts[i] - ts[i - 1] || 1);
    return vs[i - 1] + (vs[i] - vs[i - 1]) * k;
  }
  return vs[vs.length - 1];
};

function frontNormal(seg, P, Q) {
  const d = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1;
  const ux = (Q[0] - P[0]) / d, uy = (Q[1] - P[1]) / d;
  return seg === 'torso' ? [-uy, ux] : [uy, -ux];
}

// Contorno entre t0 y t1; side: 1 = solo mitad frontal, -1 = trasera, 0 = completo.
function segPath(seg, P, Q, t0 = 0, t1 = 1, side = 0, inset = 0) {
  const pr = PROFILE[seg];
  const n = frontNormal(seg, P, Q);
  const N = 8;
  const pt = (t, w) => [P[0] + (Q[0] - P[0]) * t + n[0] * w, P[1] + (Q[1] - P[1]) * t + n[1] * w];
  const fw = [], bw = [];
  for (let i = 0; i <= N; i++) {
    const t = t0 + ((t1 - t0) * i) / N;
    const f = Math.max(0, interp(pr.t, pr.f, t) - inset);
    const b = Math.max(0, interp(pr.t, pr.b, t) - inset);
    fw.push(pt(t, side === -1 ? 0 : f));
    bw.push(pt(t, side === 1 ? 0 : -b));
  }
  const pts = [...fw, ...bw.reverse()];
  return `M${pts.map((q) => q.map((v) => v.toFixed(1)).join(',')).join(' L')} Z`;
}

function drawBody(g, s, near, muscles) {
  const cls = near ? 'a-body' : 'a-body a-far';
  const legs = near ? [[s.hip, s.k1, s.a1, s.toe1]] : [[s.hip, s.k2, s.a2, s.toe2]];
  const arms = near ? [[s.sh, s.e1, s.w1]] : [[s.sh, s.e2, s.w2]];
  const segs = [];
  for (const [h, k, a, t] of legs) segs.push(['thigh', h, k], ['shin', k, a], ['foot', a, t]);
  const armSegs = [];
  for (const [sh, e, w] of arms) armSegs.push(['ua', sh, e], ['fa', e, w]);
  const paint = (list) => {
    for (const [seg, P, Q] of list) {
      g.appendChild(el('path', { d: segPath(seg, P, Q), class: cls }));
      if (!near) continue;
      for (const [m, tone] of muscles) {
        const spec = ON_BODY[m];
        if (!spec || spec[0] !== seg) continue;
        g.appendChild(el('path', { d: segPath(seg, P, Q, spec[2], spec[3], spec[1], 1.2), class: `a-mus ${tone}` }));
      }
    }
  };
  return { paintLegs: () => paint(segs), paintArms: () => {
    paint(armSegs);
    const w = near ? s.w1 : s.w2;
    g.appendChild(el('circle', { cx: w[0], cy: w[1], r: 3.4, class: cls }));
  } };
}

function drawTorso(g, s, muscles) {
  g.appendChild(el('path', { d: segPath('torso', s.hip, s.sh), class: 'a-body' }));
  for (const [m, tone] of muscles) {
    const spec = ON_BODY[m];
    if (spec?.[0] === 'torso') g.appendChild(el('path', { d: segPath('torso', s.hip, s.sh, spec[2], spec[3], spec[1], 1.2), class: `a-mus ${tone}` }));
  }
  // Cuello y cabeza
  const nk = [s.sh[0] + (s.head[0] - s.sh[0]) * 0.45, s.sh[1] + (s.head[1] - s.sh[1]) * 0.45];
  g.appendChild(el('line', { x1: s.sh[0], y1: s.sh[1], x2: nk[0], y2: nk[1], class: 'a-neck' }));
  g.appendChild(el('circle', { cx: s.head[0], cy: s.head[1], r: L.head, class: 'a-body' }));
}

function drawShoulder(g, s, muscles) {
  const delts = muscles.filter(([m]) => m.startsWith('deltoide'));
  const tone = delts.some(([, t]) => t === 'p') ? 'p' : delts.length ? 's' : null;
  g.appendChild(el('circle', { cx: s.sh[0], cy: s.sh[1], r: 6.2, class: tone ? `a-mus ${tone}` : 'a-body' }));
}

function drawFigure(g, s, arch, impl, media) {
  const muscles = [...(media?.p ?? []).map((m) => [m, 'p']), ...(media?.s ?? []).map((m) => [m, 's'])];
  const far = drawBody(g, s, false, []);
  far.paintLegs(); far.paintArms();
  const near = drawBody(g, s, true, muscles);
  drawTorso(g, s, muscles);
  near.paintLegs();
  drawLoad(g, arch, impl, s);
  near.paintArms();
  drawShoulder(g, s, muscles);
  for (const p of arch.props ?? []) {
    if (p.type === 'sled') g.appendChild(el('rect', { x: s.toe1[0] - 2, y: s.a1[1] - 24, width: 8, height: 36, rx: 2, class: 'a-prop', transform: `rotate(-50 ${s.a1[0]} ${s.a1[1]})` }));
    if (p.type === 'pad') g.appendChild(el('circle', { cx: s.a1[0], cy: s.a1[1] - 6, r: 6, class: 'a-prop' }));
    if (p.type === 'handle') g.appendChild(el('rect', { x: s.w1[0] - 3, y: s.w1[1] - 8, width: 6, height: 16, rx: 2, class: 'a-db' }));
  }
}

// Monta la animación de un ejercicio en `host`. Devuelve una función para pararla.
export function mountExerciseAnimation(host, exerciseId, tags, { onPhase } = {}) {
  const ex = EX_BY_ID[exerciseId];
  const media = ex && mediaFor(ex, tags);
  const arch = media && ARCHETYPES[media.anim];
  host.innerHTML = '';
  if (!arch) return () => {};
  arch.key = media.anim;
  const svg = el('svg', { viewBox: '0 -44 240 214', class: 'anim-svg', role: 'img', 'aria-label': `Animación: ${ex.name}` });
  const bg = el('g');
  const fig = el('g');
  svg.append(bg, fig);
  host.appendChild(svg);
  drawProps(bg, arch);

  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [tAB, tBA] = arch.ms;
  const HOLD = arch.walk ? 0 : 350;
  const cycle = tAB + tBA + 2 * HOLD;
  let raf = 0;
  let lastPhase = -1;
  const t0 = performance.now();

  const render = (pose) => {
    fig.replaceChildren();
    drawFigure(fig, solve(pose), arch, media.impl, media);
  };

  const tick = (now) => {
    if (!svg.isConnected) return;
    const t = (now - t0) % cycle;
    let k, phase;
    if (t < HOLD) { k = 0; phase = 0; }
    else if (t < HOLD + tAB) { k = (t - HOLD) / tAB; phase = 0; }
    else if (t < 2 * HOLD + tAB) { k = 1; phase = 1; }
    else { k = 1 - (t - 2 * HOLD - tAB) / tBA; phase = 1; }
    render(poseAt(arch, k));
    if (phase !== lastPhase) { lastPhase = phase; onPhase?.(arch.phases?.[phase] ?? ''); }
    raf = requestAnimationFrame(tick);
  };

  if (reduce) { render(poseAt(arch, 0.6)); onPhase?.(arch.phases?.join(' · ') ?? ''); }
  else raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}

// Para la hoja de depuración: dibuja una pose concreta sin animar.
export function renderStatic(host, exerciseId, k, tags) {
  const ex = EX_BY_ID[exerciseId];
  const media = mediaFor(ex, tags);
  const arch = ARCHETYPES[media.anim];
  arch.key = media.anim;
  const svg = el('svg', { viewBox: '0 -44 240 214', class: 'anim-svg' });
  const bg = el('g'); const fig = el('g');
  svg.append(bg, fig);
  drawProps(bg, arch);
  drawFigure(fig, solve(poseAt(arch, k)), arch, media.impl, media);
  host.appendChild(svg);
}
