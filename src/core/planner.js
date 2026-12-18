// Generador del plan semanal y presupuesto de tiempo.
// Elige ejercicios por patrón según equipamiento y lesiones, fija series/reps/RIR
// por objetivo y nivel, y ajusta el volumen al tiempo real disponible.

import { EXERCISES, EX_BY_ID } from './exercises.js';
import { equipmentTags, uid } from './schema.js';
import { isAvailable, isTimed } from './engine.js';
import { contraZones, zoneNameLower } from './zones.js';

// [patrón, rol, variante]
const T = {
  FB_A: { name: 'Cuerpo completo A', focus: 'Rodilla · Empuje H · Tracción H', slots: [['rodilla', 'main'], ['empuje_h', 'main'], ['traccion_h', 'secondary'], ['cadera', 'secondary', 1], ['empuje_v', 'accessory'], ['core', 'accessory']] },
  FB_B: { name: 'Cuerpo completo B', focus: 'Cadera · Tracción V · Empuje V', slots: [['cadera', 'main'], ['traccion_v', 'main'], ['empuje_v', 'secondary'], ['rodilla', 'secondary', 1], ['traccion_h', 'accessory'], ['acarreo', 'accessory']] },
  FB_C: { name: 'Cuerpo completo C', focus: 'Volumen y unilateral', slots: [['rodilla', 'secondary', 2], ['empuje_h', 'secondary', 1], ['traccion_v', 'secondary', 1], ['cadera', 'accessory', 1], ['traccion_h', 'accessory', 1], ['core', 'accessory', 1]] },
  UP_A: { name: 'Torso A', focus: 'Empuje H · Tracción H', slots: [['empuje_h', 'main'], ['traccion_h', 'main'], ['empuje_v', 'secondary'], ['traccion_v', 'secondary'], ['empuje_v', 'accessory'], ['traccion_h', 'accessory']] },
  LO_A: { name: 'Pierna A', focus: 'Rodilla dominante', slots: [['rodilla', 'main'], ['cadera', 'secondary', 1], ['rodilla', 'accessory', 1], ['cadera', 'accessory'], ['core', 'accessory'], ['acarreo', 'accessory']] },
  UP_B: { name: 'Torso B', focus: 'Empuje V · Tracción V', slots: [['empuje_v', 'main'], ['traccion_v', 'main'], ['empuje_h', 'secondary', 1], ['traccion_h', 'secondary', 1], ['empuje_v', 'accessory', 1], ['traccion_h', 'accessory', 1]] },
  LO_B: { name: 'Pierna B', focus: 'Bisagra de cadera', slots: [['cadera', 'main'], ['rodilla', 'secondary', 1], ['cadera', 'accessory', 2], ['rodilla', 'accessory', 2], ['core', 'accessory', 1], ['acarreo', 'accessory', 1]] },
  PUSH_A: { name: 'Empuje A', focus: 'Pecho, hombro y core', slots: [['empuje_h', 'main'], ['empuje_v', 'secondary'], ['empuje_h', 'secondary', 1], ['empuje_v', 'accessory'], ['core', 'accessory']] },
  PULL_A: { name: 'Tracción A', focus: 'Espalda y agarre', slots: [['traccion_v', 'main'], ['traccion_h', 'secondary'], ['traccion_v', 'secondary', 1], ['traccion_h', 'accessory'], ['acarreo', 'accessory']] },
  LEGS_A: { name: 'Pierna A', focus: 'Rodilla y cadera', slots: [['rodilla', 'main'], ['cadera', 'secondary', 1], ['rodilla', 'accessory', 1], ['cadera', 'accessory'], ['core', 'accessory', 1]] },
  PUSH_B: { name: 'Empuje B', focus: 'Hombro, pecho y core', slots: [['empuje_v', 'main'], ['empuje_h', 'secondary', 1], ['empuje_h', 'accessory', 2], ['empuje_v', 'accessory', 1], ['core', 'accessory', 2]] },
  PULL_B: { name: 'Tracción B', focus: 'Espalda media y agarre', slots: [['traccion_h', 'main'], ['traccion_v', 'secondary', 1], ['traccion_h', 'secondary', 1], ['traccion_v', 'accessory', 1], ['acarreo', 'accessory', 1]] },
  LEGS_B: { name: 'Pierna B', focus: 'Cadera y unilateral', slots: [['cadera', 'main'], ['rodilla', 'secondary', 1], ['cadera', 'accessory', 2], ['rodilla', 'accessory', 2], ['core', 'accessory']] },
};

const SPLITS = {
  2: ['FB_A', 'FB_B'],
  3: ['FB_A', 'FB_B', 'FB_C'],
  4: ['UP_A', 'LO_A', 'UP_B', 'LO_B'],
  5: ['UP_A', 'LO_A', 'UP_B', 'LO_B', 'FB_C'],
  6: ['PUSH_A', 'PULL_A', 'LEGS_A', 'PUSH_B', 'PULL_B', 'LEGS_B'],
};

// Series × reps @ RIR y descanso (s) por objetivo y rol.
const SCHEMES = {
  fuerza:      { main: [4, 3, 5, 2, 180], secondary: [3, 5, 7, 2, 150], accessory: [3, 8, 12, 2, 90] },
  hipertrofia: { main: [3, 6, 8, 2, 150], secondary: [3, 8, 10, 2, 120], accessory: [3, 10, 15, 1, 75] },
  recomp:      { main: [3, 6, 8, 2, 150], secondary: [3, 8, 12, 2, 105], accessory: [3, 12, 15, 1, 60] },
  salud:       { main: [3, 8, 10, 3, 120], secondary: [3, 10, 12, 3, 90], accessory: [2, 12, 15, 2, 60] },
};

export function scheme(goal, role, level, ex, age = 30) {
  let [sets, repMin, repMax, rir, rest] = (SCHEMES[goal] ?? SCHEMES.hipertrofia)[role];
  if (ex.pattern === 'core') {
    [sets, repMin, repMax, rir, rest] = isTimed(ex) ? [3, 20, 40, 2, 60] : [3, 8, 12, 2, 60];
  } else if (ex.pattern === 'acarreo') {
    [sets, repMin, repMax, rir, rest] = [3, 30, 45, 2, 90];
  } else if (isTimed(ex)) {
    [repMin, repMax] = [20, 40];
  }
  if (level === 'novato') { sets = Math.min(sets, 3); rir = Math.max(rir, 2); }
  // Edad: más margen y rangos algo más altos con la edad; sin cargas casi máximas en menores.
  if (age < 18) { repMin = Math.max(repMin, 6); repMax = Math.max(repMax, repMin + 2); rir = Math.max(rir, 2); }
  if (age >= 50 && role === 'main') { rir = Math.max(rir, 2); repMin = Math.max(repMin, 5); repMax = Math.max(repMax, repMin + 2); }
  if (age >= 65) { rir = Math.max(rir, role === 'main' ? 3 : 2); repMin = Math.max(repMin, 6); repMax = Math.max(repMax, repMin + 3); sets = Math.min(sets, 3); rest = Math.max(rest, 90); }
  if (level === 'avanzado' && role === 'main' && goal !== 'salud') sets += 1;
  // Peso corporal sin lastre: rangos algo más altos.
  if (ex.load === 'bw' && ex.pattern !== 'core' && role !== 'main') { repMin += 2; repMax += 3; }
  if (ex.load === 'bw' && repMax < 8) { repMin = Math.max(repMin, 5); repMax = 8; }
  return { sets, repMin, repMax, rir, rest };
}

// Ejercicios técnicamente exigentes o de alto riesgo que se evitan según perfil.
const HIGH_DEMAND = ['peso_muerto', 'sentadilla_trasera', 'sentadilla_frontal', 'press_militar', 'remo_barra', 'swing_kb', 'rueda_abdominal', 'fondos', 'pike_pushup'];
const TECHNICAL = ['sentadilla_frontal', 'swing_kb', 'rueda_abdominal'];

export function excludedByProfile(profile) {
  const out = new Set();
  if ((profile.age ?? 30) >= 65) HIGH_DEMAND.forEach((id) => out.add(id));
  if (profile.level === 'novato' || (profile.age ?? 30) < 16) TECHNICAL.forEach((id) => out.add(id));
  return out;
}

const ROLE_TIER_ORDER = { main: [1, 2, 3], secondary: [2, 1, 3], accessory: [3, 2, 1] };

export function candidatesFor(pattern, role, tags, injuries, excluded = new Set()) {
  const order = ROLE_TIER_ORDER[role];
  return EXERCISES.filter((e) => e.pattern === pattern && isAvailable(e, tags, injuries) && !excluded.has(e.id))
    .sort((a, b) => order.indexOf(a.tier) - order.indexOf(b.tier));
}

function pick(pattern, role, variant, tags, injuries, usedInDay, usedInPlan, excluded) {
  const c = candidatesFor(pattern, role, tags, injuries, excluded);
  if (!c.length) return null;
  const pool = c.filter((e) => !usedInDay.has(e.id));
  if (!pool.length) return null; // mejor un hueco que repetir ejercicio en el día
  // Para no repetir en toda la semana, prioriza los menos usados manteniendo el orden por rol.
  const start = (variant ?? 0) % pool.length;
  const rotated = [...pool.slice(start), ...pool.slice(0, start)];
  if (role !== 'main') rotated.sort((a, b) => (usedInPlan.get(a.id) ?? 0) - (usedInPlan.get(b.id) ?? 0));
  return rotated[0];
}

// ── Presupuesto de tiempo ───────────────────────────────────────────
const WORK_S = 40;      // duración media de una serie
const TRANSITION_S = 20; // cambio entre ejercicios de una superserie
const GENERAL_WARMUP_MIN = 5;

export function estimateMinutes(day) {
  let s = (GENERAL_WARMUP_MIN + (day.extraWarmup ?? 0)) * 60;
  const seen = new Set();
  for (const slot of day.slots) {
    if (seen.has(slot.uid)) continue;
    const ex = EX_BY_ID[slot.exerciseId];
    const work = isTimed(ex) ? slot.repMax : WORK_S;
    if (slot.role === 'main') s += 180; // series de aproximación
    const partner = slot.ss ? day.slots.find((o) => o.ss === slot.ss && o.uid !== slot.uid) : null;
    if (partner) {
      seen.add(partner.uid);
      const pex = EX_BY_ID[partner.exerciseId];
      const pwork = isTimed(pex) ? partner.repMax : WORK_S;
      const sets = Math.max(slot.sets, partner.sets);
      s += sets * (work + TRANSITION_S + pwork + Math.max(slot.rest, partner.rest));
    } else {
      s += slot.sets * (work + slot.rest);
    }
    seen.add(slot.uid);
  }
  return Math.round(s / 60);
}

const SS_LETTERS = ['A', 'B', 'C', 'D'];

function pairAccessories(day) {
  const free = day.slots.filter((s) => s.role === 'accessory' && !s.ss);
  for (let i = 0; i + 1 < free.length; i += 2) {
    const letter = SS_LETTERS.find((l) => !day.slots.some((s) => s.ss === l));
    if (!letter) return false;
    free[i].ss = letter; free[i + 1].ss = letter;
    // En superserie juntamos los dos ejercicios en el orden del día.
    const idxA = day.slots.indexOf(free[i]);
    day.slots.splice(day.slots.indexOf(free[i + 1]), 1);
    day.slots.splice(idxA + 1, 0, free[i + 1]);
    return true;
  }
  return false;
}

export function fitToTime(day, minutes) {
  const each = (role, fn) => { let ch = false; for (const s of day.slots) if (s.role === role && fn(s)) ch = true; return ch; };
  const dropLast = (roles) => {
    if (day.slots.length <= 3) return false;
    const last = [...day.slots].reverse().find((s) => roles.includes(s.role));
    if (!last) return false;
    if (last.ss) for (const o of day.slots) if (o.ss === last.ss) delete o.ss;
    day.slots.splice(day.slots.indexOf(last), 1);
    return true;
  };
  // Orden de recortes: del que menos afecta al estímulo al que más.
  const steps = [
    () => each('accessory', (s) => s.sets > 2 && (s.sets = 2)),
    () => pairAccessories(day),
    () => each('secondary', (s) => s.sets > 2 && (s.sets -= 1)),
    () => each('main', (s) => s.sets > 3 && (s.sets -= 1)),
    () => dropLast(['accessory']),
    // Sesiones cortas: descansos algo más breves (sin bajar de lo razonable).
    () => each('main', (s) => s.rest > 150 && (s.rest = 150)) | each('secondary', (s) => s.rest > 90 && (s.rest = 90)) | each('accessory', (s) => s.rest > 60 && (s.rest = 60)),
    () => dropLast(['secondary']),
  ];
  let guard = 0;
  while (estimateMinutes(day) > minutes && guard++ < 40) {
    const progressed = steps.some((fn) => fn() && true);
    if (!progressed) break;
  }
  // Si sobra tiempo, una serie extra en los compuestos (sin pasarse).
  for (const s of day.slots) {
    if (s.role === 'accessory' || s.sets >= (s.role === 'main' ? 5 : 4)) continue;
    s.sets += 1;
    if (estimateMinutes(day) > minutes) s.sets -= 1;
  }
  return day;
}

// Un accesorio nunca se programa como básico pesado, y viceversa.
export function effectiveRole(ex, role) {
  if (ex.tier === 3) return 'accessory';
  if (ex.tier === 1 && role === 'accessory') return 'secondary';
  return role;
}

export function makeSlot(exId, wantedRole, profile) {
  const ex = EX_BY_ID[exId];
  const role = effectiveRole(ex, wantedRole);
  return { uid: uid('slot'), exerciseId: exId, pattern: ex.pattern, role, ...scheme(profile.goal, role, profile.level, ex, profile.age) };
}

export function generatePlan(profile) {
  const tags = equipmentTags(profile);
  const injuries = profile.injuries ?? [];
  const keys = SPLITS[profile.days] ?? SPLITS[3];
  const usedInPlan = new Map();
  const excluded = excludedByProfile(profile);
  const extraWarmup = (profile.age ?? 30) >= 50 ? 3 : 0;
  const days = keys.map((key, i) => {
    const t = T[key];
    const usedInDay = new Set();
    const slots = [];
    for (const [pattern, role, variant] of t.slots) {
      const ex = pick(pattern, role, variant, tags, injuries, usedInDay, usedInPlan, excluded);
      if (!ex) continue;
      usedInDay.add(ex.id);
      usedInPlan.set(ex.id, (usedInPlan.get(ex.id) ?? 0) + 1);
      slots.push(makeSlot(ex.id, role, profile));
    }
    // Con equipamiento o lesiones muy restrictivos, rellena con trabajo seguro.
    for (const pattern of ['core', 'acarreo', 'cadera', 'rodilla', 'core']) {
      if (slots.length >= 3) break;
      const ex = pick(pattern, 'accessory', slots.length, tags, injuries, usedInDay, usedInPlan, excluded);
      if (!ex) continue;
      usedInDay.add(ex.id);
      slots.push(makeSlot(ex.id, 'accessory', profile));
    }
    const day = { id: uid('day'), name: t.name, focus: t.focus, slots, extraWarmup };
    return fitToTime(day, profile.minutes);
  });
  // Nombres únicos (p. ej. 5 días con dos "Pierna").
  const seen = {};
  for (const d of days) { seen[d.name] = (seen[d.name] ?? 0) + 1; if (seen[d.name] > 1) d.name += ` ${seen[d.name]}`; }
  return { days, nextDay: 0, generatedAt: Date.now() };
}

// Explicación humana de cómo se ha adaptado el plan al perfil (se muestra antes de entrenar).
export function adaptations(profile) {
  const out = [];
  const tags = equipmentTags(profile);
  const inj = profile.injuries ?? [];
  const age = profile.age ?? 30;
  if (inj.length) {
    const n = EXERCISES.filter((e) => contraZones(e.id).some((z) => inj.includes(z))).length;
    out.push(`Por tus zonas sensibles (${inj.map(zoneNameLower).join(', ')}) he retirado ${n} ejercicios que suelen cargarlas y uso variantes amables.`);
  }
  const unavailable = EXERCISES.filter((e) => !e.eq.some((g) => g.every((t) => tags.has(t)))).length;
  if (unavailable) out.push(`Con tu material quedan fuera ${unavailable} ejercicios: nunca te pediré algo que no puedas hacer.`);
  if (age >= 65) out.push('Con tu edad priorizo variantes estables (máquinas, mancuernas, cajón), rangos de 6+ repeticiones, 3 repeticiones en recámara en los básicos y calentamiento más largo.');
  else if (age >= 50) out.push('Con tu edad dejo al menos 2 repeticiones en recámara en los básicos, evito series de menos de 5 repeticiones y alargo el calentamiento 3 minutos.');
  else if (age < 18) out.push('Al estar en edad de crecimiento, nada de cargas casi máximas: mínimo 6 repeticiones y técnica por delante.');
  if (profile.level === 'novato') out.push('Como empiezas, máximo 3 series por ejercicio y dejo fuera los ejercicios más técnicos hasta que domines lo básico.');
  out.push(`Cada sesión está ajustada a ${profile.minutes} minutos; si no cabe, agrupo accesorios en superseries.`);
  return out;
}

// ── Propuestas alternativas para el día ─────────────────────────────
// Tres maneras de entrenar hoy, todas filtradas por material, lesiones y edad.
const clone = (d) => JSON.parse(JSON.stringify(d));

// Exprés: unos 55 % del tiempo, priorizando los básicos.
export function expressDay(day, profile) {
  const d = clone(day);
  const target = Math.max(20, Math.round((profile.minutes * 0.55) / 5) * 5);
  for (const s of d.slots) {
    s.uid = uid('slot');
    if (s.role !== 'main') s.sets = Math.min(s.sets, 2);
    else s.sets = Math.min(s.sets, 3);
  }
  // Fuera superseries previas: se recalculan.
  for (const s of d.slots) delete s.ss;
  fitToTime(d, target);
  d.name = `${day.name} exprés`;
  d.kind = 'expres';
  d.minutesTarget = target;
  return d;
}

// Variante: mismos patrones y roles, otros ejercicios.
export function variantDay(day, profile) {
  const tags = equipmentTags(profile);
  const excluded = excludedByProfile(profile);
  const used = new Set(day.slots.map((s) => s.exerciseId));
  const slots = [];
  for (const s of day.slots) {
    const c = candidatesFor(s.pattern, s.role, tags, profile.injuries ?? [], excluded).filter((e) => !used.has(e.id));
    const ex = c[0];
    if (!ex) { slots.push({ ...clone(s), uid: uid('slot') }); continue; }
    used.add(ex.id);
    slots.push(makeSlot(ex.id, s.role, profile));
  }
  const d = { ...clone(day), id: uid('day'), slots, name: `${day.name} variante`, kind: 'variante' };
  for (const s of d.slots) delete s.ss;
  return fitToTime(d, profile.minutes);
}

export function dayProposals(plan, dayIndex, profile) {
  const base = plan.days[dayIndex];
  return [
    { kind: 'plan', title: 'Según el plan', why: 'La sesión que toca para seguir progresando.', day: base },
    { kind: 'expres', title: 'Exprés', why: 'Poco tiempo hoy: los básicos primero, menos series y accesorios en superserie.', day: expressDay(base, profile) },
    { kind: 'variante', title: 'Variante', why: 'Mismos patrones con otros ejercicios: si el material está ocupado o te apetece cambiar.', day: variantDay(base, profile) },
  ];
}
