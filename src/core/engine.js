// Motor determinista de entrenamiento: e1RM, doble progresión, readiness,
// semáforo de dolor, aproximaciones, estancamiento, fatiga y descarga.
// Módulo puro: sin DOM ni almacenamiento. Todo es testeable en Node.

import { EX_BY_ID, EXERCISES } from './exercises.js';
import { loadZones, contraZones, sensitiveZones } from './zones.js';

export const DAY_MS = 86_400_000;

// ── Utilidades de ejercicio ─────────────────────────────────────────
export const isTimed = (ex) => ex.load === 'time' || !!ex.timed;
export const hasLoad = (ex) => ex.load !== 'time';
export const isBarbell = (ex) => ex.eq.some((g) => g.includes('barbell'));

export function loadStep(ex) {
  return isBarbell(ex) ? 1.25 : 0.5;
}

export function roundLoad(kg, ex) {
  const step = loadStep(ex);
  return Math.max(0, Math.round(kg / step) * step);
}

// Incremento de doble progresión: +1.25/+2.5 tren superior, +2.5/+5 tren inferior.
export function increment(ex, easy) {
  if (ex.lower) return easy ? 5 : 2.5;
  return easy ? 2.5 : 1.25;
}

export function defaultStartKg(ex) {
  if (!hasLoad(ex) || ex.load === 'bw') return 0;
  if (isBarbell(ex)) return 20; // barra vacía
  if (ex.eq.some((g) => g.includes('dumbbell') || g.includes('kettlebell'))) return ex.lower ? 12 : 8;
  return 20; // poleas y máquinas: placa de tanteo
}

// Carga efectiva (para e1RM y tonelaje): peso corporal + lastre en 'bw'.
export function effectiveLoad(ex, kg, bodyweight = 0) {
  if (!hasLoad(ex)) return 0;
  if (ex.load === 'bw') return (bodyweight || 0) + (kg || 0);
  return kg || 0;
}

// ── e1RM ────────────────────────────────────────────────────────────
// Epley sobre repeticiones hasta el fallo (reps + RIR). Por encima de ~15
// repeticiones efectivas la estimación pierde fiabilidad y no se calcula.
export function e1rm(load, reps, rir = 0) {
  if (!load || !reps || reps < 1) return null;
  const toFailure = reps + Math.min(Math.max(rir ?? 0, 0), 4);
  if (toFailure > 15) return null;
  if (toFailure === 1) return round1(load);
  return round1(load * (1 + toFailure / 30));
}

// Fórmula de Brzycki, disponible como alternativa.
export function e1rmBrzycki(load, reps, rir = 0) {
  const r = reps + Math.min(Math.max(rir ?? 0, 0), 4);
  if (!load || r < 1 || r >= 37 || r > 15) return null;
  return round1(load * (36 / (37 - r)));
}

export function setE1rm(ex, set, bodyweight) {
  if (!ex || isTimed(ex) || set.warmup) return null;
  return e1rm(effectiveLoad(ex, set.kg, bodyweight), set.reps, set.rir);
}

export const round1 = (n) => Math.round(n * 10) / 10;

// ── Historial ───────────────────────────────────────────────────────
export const workingSets = (block) => (block?.sets ?? []).filter((s) => !s.warmup);

// Últimos bloques completados de un ejercicio, del más reciente al más antiguo.
export function performances(sessions, exerciseId, limit = 10) {
  const out = [];
  for (let i = sessions.length - 1; i >= 0 && out.length < limit; i--) {
    const s = sessions[i];
    for (const b of s.blocks ?? []) {
      if (b.exerciseId === exerciseId && workingSets(b).length) {
        out.push({ session: s, block: b });
        break;
      }
    }
  }
  return out;
}

export function bestE1rm(sessions, exerciseId, bodyweight) {
  const ex = EX_BY_ID[exerciseId];
  let best = null;
  for (const s of sessions) for (const b of s.blocks ?? []) {
    if (b.exerciseId !== exerciseId) continue;
    for (const set of workingSets(b)) {
      const v = setE1rm(ex, set, s.bodyweight ?? bodyweight);
      if (v && (!best || v > best)) best = v;
    }
  }
  return best;
}

export function blockBestE1rm(block, bodyweight) {
  const ex = EX_BY_ID[block.exerciseId];
  let best = null;
  for (const set of workingSets(block)) {
    const v = setE1rm(ex, set, bodyweight);
    if (v && (!best || v > best)) best = v;
  }
  return best;
}

// Carga de referencia de un bloque: la más usada en las series efectivas.
export function referenceKg(block) {
  const ws = workingSets(block);
  if (!ws.length) return 0;
  const counts = new Map();
  for (const s of ws) counts.set(s.kg, (counts.get(s.kg) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
}

// ── Doble progresión ────────────────────────────────────────────────
// Devuelve la prescripción para la próxima sesión de un slot del plan.
//   { kg, reps, reason, last }  donde reason ∈
//   'calibracion' | 'subida' | 'reps' | 'mantener_fallo' | 'bajada' | 'consolidar'
// Sin material de carga (solo la variante de peso corporal es posible), no hay kilos que proponer.
export function loadableWith(ex, tags) {
  if (!tags) return true;
  return ex.eq.some((g) => g.every((t) => tags.has(t)) && g.some((t) => t !== 'bodyweight'));
}

export function prescribe(slot, sessions, { consolidate = false, tags = null } = {}) {
  const ex = EX_BY_ID[slot.exerciseId];
  const [prev] = performances(sessions, slot.exerciseId, 1);
  if (!prev) {
    return { kg: loadableWith(ex, tags) ? defaultStartKg(ex) : 0, reps: slot.repMin, reason: 'calibracion', last: null };
  }
  const { block } = prev;
  const ws = workingSets(block);
  const targetRir = block.target?.rir ?? slot.rir;
  const lastKg = referenceKg(block);
  const atKg = ws.filter((s) => s.kg === lastKg);
  const minReps = Math.min(...atKg.map((s) => s.reps));
  const last = { kg: lastKg, reps: minReps, rir: Math.min(...atKg.map((s) => s.rir ?? 2)), sets: ws.length, date: prev.session.startedAt };

  const plannedSets = block.target?.sets ?? slot.sets;
  const allTop = ws.length >= Math.min(plannedSets, slot.sets) &&
    ws.every((s) => s.reps >= slot.repMax && (s.rir ?? 0) >= targetRir);
  const easy = ws.every((s) => (s.rir ?? 0) >= targetRir + 1);
  const unplannedFailure = targetRir > 0 && ws.some((s) => s.rir === 0);
  const belowCount = ws.filter((s) => s.reps < slot.repMin).length;

  if (allTop && !unplannedFailure) {
    if (consolidate) return { kg: lastKg, reps: slot.repMax, reason: 'consolidar', last };
    if (!hasLoad(ex)) return { kg: 0, reps: slot.repMax, reason: 'tope_tiempo', last };
    return { kg: roundLoad(lastKg + increment(ex, easy), ex), reps: slot.repMin, reason: 'subida', last, easy };
  }
  if (belowCount >= Math.ceil(ws.length / 2) && hasLoad(ex) && lastKg > 0) {
    return { kg: roundLoad(lastKg * 0.95, ex), reps: slot.repMin, reason: 'bajada', last };
  }
  if (unplannedFailure) {
    return { kg: lastKg, reps: Math.max(slot.repMin, Math.min(minReps, slot.repMax)), reason: 'mantener_fallo', last };
  }
  const reps = Math.min(slot.repMax, Math.max(slot.repMin, minReps + 1));
  return { kg: lastKg, reps, reason: 'reps', last };
}

// ── Readiness pre-sesión ────────────────────────────────────────────
// Cada ítem de 1 (peor) a 5 (mejor): sueño, energía (inverso del estrés), agujetas (5 = ninguna).
export function readinessScore({ sleep, energy, doms }) {
  const vals = [sleep, energy, doms].map(Number);
  const score = round1(vals.reduce((a, b) => a + b, 0) / 3);
  const worst = Math.min(...vals);
  let level = 'alta';
  if (score < 2.5 || worst === 1) level = 'baja';
  else if (score < 3.4) level = 'media';
  return { sleep, energy, doms, score, level };
}

export function readinessAdjustment(level) {
  if (level === 'baja') return { setDelta: -1, loadFactor: 0.93, rirDelta: 1 };
  if (level === 'media') return { setDelta: -1, loadFactor: 1, rirDelta: 0 };
  return { setDelta: 0, loadFactor: 1, rirDelta: 0 };
}

// ── Aproximaciones ──────────────────────────────────────────────────
export function warmupPlan(ex, kg, role) {
  if (!hasLoad(ex) || ex.load === 'bw' || isTimed(ex) || !kg) return [];
  const bar = isBarbell(ex) ? 20 : 0;
  const ramp = role === 'main'
    ? (kg >= 60 ? [[0.4, 5], [0.6, 3], [0.8, 2]] : kg >= 30 ? [[0.5, 5], [0.75, 3]] : [[0.5, 6]])
    : role === 'secondary' && kg >= 20 ? [[0.6, 5]] : [];
  const out = [];
  for (const [pct, reps] of ramp) {
    const w = Math.max(bar, roundLoad(kg * pct, ex));
    if (w < kg && !out.some((o) => o.kg === w)) out.push({ kg: w, reps });
  }
  return out;
}

// ── Disponibilidad y sustituciones ──────────────────────────────────
export function isAvailable(ex, tags, injuries = []) {
  const eqOk = ex.eq.some((group) => group.every((t) => tags.has(t)));
  const safe = !contraZones(ex.id).some((z) => injuries.includes(z));
  return eqOk && safe;
}

// Alternativas ordenadas: primero las directas, luego mismo patrón.
// `avoidZones` excluye las que cargan la zona dolorida.
export function alternativesFor(exId, tags, injuries = [], { avoidZones = [], exclude = [] } = {}) {
  const ex = EX_BY_ID[exId];
  if (!ex) return [];
  const ok = (c) => c.id !== exId && !exclude.includes(c.id) && isAvailable(c, tags, injuries) &&
    !sensitiveZones(c.id).some((z) => avoidZones.includes(z));
  const direct = ex.alts.map((id) => EX_BY_ID[id]).filter(Boolean).filter(ok);
  const same = EXERCISES.filter((c) => c.pattern === ex.pattern && ok(c) && !direct.includes(c))
    .sort((a, b) => Math.abs(a.tier - ex.tier) - Math.abs(b.tier - ex.tier));
  return [...direct, ...same];
}

// ── Semáforo articular ──────────────────────────────────────────────
export function painZone(level) {
  if (level <= 2) return 'verde';
  if (level <= 4) return 'ambar';
  return 'rojo';
}

// Zona articular a la que probablemente corresponde la molestia.
export function likelyZones(ex) {
  const z = loadZones(ex.id);
  if (z.length) return [...new Set([...ex.stress, ...z])];
  const byPattern = { empuje_h: ['hombro'], empuje_v: ['hombro'], traccion_h: ['hombro'], traccion_v: ['hombro'],
    rodilla: ['rodilla'], cadera: ['lumbar'], core: ['lumbar'], acarreo: ['muneca'] };
  return byPattern[ex.pattern] ?? [];
}

export function recentPain(painLog, exId, now = Date.now()) {
  const p = painLog?.[exId];
  if (!p) return null;
  return now - p.date < 28 * DAY_MS ? p : null;
}

// ── Fatiga, estancamiento y descarga ────────────────────────────────
const sessionHitFailure = (s) => (s.blocks ?? []).some((b) => workingSets(b).some((x) => x.rir === 0 && (b.target?.rir ?? 2) > 0));

// Sesiones consecutivas (desde la última) con al menos una serie al fallo no buscado.
export function consecutiveFailureSessions(sessions) {
  let n = 0;
  for (let i = sessions.length - 1; i >= 0; i--) {
    if (sessionHitFailure(sessions[i])) n++;
    else break;
  }
  return n;
}

// Freno protector: ¿consolidar cargas hoy?
export function protectiveBrake(sessions, readiness) {
  const streak = consecutiveFailureSessions(sessions);
  const low = readiness?.level === 'baja';
  return { active: streak >= 3 || (streak >= 2 && low), streak, lowReadiness: low };
}

// Estancado: las últimas 3 apariciones no superan el mejor e1RM previo.
export function isStagnant(sessions, exId, bodyweight) {
  const perf = performances(sessions, exId, 6);
  if (perf.length < 4) return false;
  const recent = perf.slice(0, 3).map((p) => blockBestE1rm(p.block, bodyweight) ?? 0);
  const before = perf.slice(3).map((p) => blockBestE1rm(p.block, bodyweight) ?? 0);
  return Math.max(...recent) <= Math.max(...before);
}

// Semanas consecutivas entrenando desde la última descarga.
export function weeksSinceDeload(sessions, now = Date.now()) {
  const lastDeload = [...sessions].reverse().find((s) => s.deload);
  const from = lastDeload ? lastDeload.startedAt : sessions[0]?.startedAt;
  if (!from) return 0;
  return Math.floor((now - from) / (7 * DAY_MS));
}

export function deloadSuggestion(sessions, plan, bodyweight, now = Date.now()) {
  if (sessions.length < 8) return null;
  const weeks = weeksSinceDeload(sessions, now);
  const mains = [...new Set((plan?.days ?? []).flatMap((d) => d.slots.filter((s) => s.role === 'main').map((s) => s.exerciseId)))];
  const stalled = mains.filter((id) => isStagnant(sessions, id, bodyweight));
  const recent = sessions.slice(-5).filter((s) => s.readiness);
  const avgReady = recent.length ? recent.reduce((a, s) => a + s.readiness.score, 0) / recent.length : 5;
  if (weeks >= 5 && (stalled.length >= 2 || avgReady < 2.8)) return { weeks, stalled, avgReady: round1(avgReady), reason: stalled.length >= 2 ? 'estancamiento' : 'fatiga' };
  if (weeks >= 8) return { weeks, stalled, avgReady: round1(avgReady), reason: 'calendario' };
  return null;
}

export const DELOAD = { setFactor: 0.5, loadFactor: 0.9, rirDelta: 2 };

// ── Avisos al registrar una serie ───────────────────────────────────
export function bigJump(ex, targetKg, kg) {
  if (!hasLoad(ex) || !targetKg) return false;
  const limit = Math.max(targetKg * 1.1, targetKg + 2 * increment(ex, true));
  return kg > limit;
}

// ¿Esta serie es un récord? Devuelve { type: 'e1rm'|'reps', value, prev } o null.
export function detectRecord(sessions, exId, set, bodyweight) {
  const ex = EX_BY_ID[exId];
  if (!ex || set.warmup || isTimed(ex)) return null;
  const value = setE1rm(ex, set, bodyweight);
  if (!value) return null;
  const prev = bestE1rm(sessions, exId, bodyweight);
  if (prev === null) return null; // la primera vez no es récord: es calibración
  if (value > prev) return { type: 'e1rm', value, prev };
  // Récord de repeticiones con la misma carga o más.
  let bestRepsAtKg = 0;
  for (const s of sessions) for (const b of s.blocks ?? []) {
    if (b.exerciseId !== exId) continue;
    for (const w of workingSets(b)) if (w.kg >= set.kg) bestRepsAtKg = Math.max(bestRepsAtKg, w.reps);
  }
  if (bestRepsAtKg && set.reps > bestRepsAtKg) return { type: 'reps', value: set.reps, prev: bestRepsAtKg, kg: set.kg };
  return null;
}

export function tonnage(session, bodyweight) {
  let t = 0;
  for (const b of session.blocks ?? []) {
    const ex = EX_BY_ID[b.exerciseId];
    if (!ex || isTimed(ex)) continue;
    for (const s of workingSets(b)) t += effectiveLoad(ex, s.kg, session.bodyweight ?? bodyweight) * s.reps;
  }
  return Math.round(t);
}
