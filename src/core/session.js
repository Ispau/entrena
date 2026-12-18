// Construcción y cierre de sesiones a partir del plan, el historial y el readiness.

import { EX_BY_ID } from './exercises.js';
import { uid, equipmentTags } from './schema.js';
import {
  prescribe, readinessAdjustment, warmupPlan, protectiveBrake, roundLoad, hasLoad,
  DELOAD, workingSets, tonnage, blockBestE1rm, bestE1rm, alternativesFor,
} from './engine.js';
import { sensitiveZones, FALLBACK_PATTERN } from './zones.js';
import { EXERCISES as ALL_EX } from './exercises.js';
import { isAvailable } from './engine.js';

// Cambia por hoy los ejercicios que cargan una zona con molestia.
export function careForZones(day, zones, tags, injuries) {
  if (!zones?.length) return { day, swaps: [] };
  const swaps = [];
  const used = new Set(day.slots.map((s) => s.exerciseId));
  const slots = [];
  for (const s of day.slots) {
    const hit = sensitiveZones(s.exerciseId).filter((z) => zones.includes(z));
    if (!hit.length) { slots.push(s); continue; }
    let alt = alternativesFor(s.exerciseId, tags, injuries, { avoidZones: zones, exclude: [...used] })[0];
    if (!alt) {
      const fb = FALLBACK_PATTERN[s.pattern];
      const tierWanted = EX_BY_ID[s.exerciseId].tier;
      alt = ALL_EX.filter((e) => e.pattern === fb && !used.has(e.id) && (!tags || isAvailable(e, tags, injuries)) && !sensitiveZones(e.id).some((z) => zones.includes(z)))
        .sort((a, b) => Math.abs(a.tier - tierWanted) - Math.abs(b.tier - tierWanted))[0];
    }
    if (alt) { used.add(alt.id); slots.push({ ...s, exerciseId: alt.id, pattern: alt.pattern }); swaps.push({ from: s.exerciseId, to: alt.id, zone: hit[0] }); }
    else swaps.push({ from: s.exerciseId, to: null, zone: hit[0] });
  }
  return { day: { ...day, slots }, swaps };
}

export function buildSession(state, dayIndex, readiness, { deload = false, day: override = null, painZones = [] } = {}) {
  const tagsAll = state.profile ? equipmentTags(state.profile) : null;
  const cared = careForZones(override ?? state.plan.days[dayIndex], painZones, tagsAll, state.profile?.injuries ?? []);
  const day = cared.day;
  const adj = readiness ? readinessAdjustment(readiness.level) : readinessAdjustment('alta');
  const brake = protectiveBrake(state.sessions, readiness);
  const tags = state.profile ? equipmentTags(state.profile) : null;
  const adjustments = [];
  if (deload) adjustments.push('deload');
  else if (readiness?.level === 'baja') adjustments.push('readiness_baja');
  else if (readiness?.level === 'media') adjustments.push('readiness_media');
  if (brake.active) adjustments.push('freno');

  const blocks = day.slots.map((slot) => {
    const ex = EX_BY_ID[slot.exerciseId];
    const p = prescribe(slot, state.sessions, { consolidate: brake.active || deload, tags });
    let sets = slot.sets;
    let kg = p.kg;
    let rir = slot.rir;
    let reps = p.reps;
    if (deload) {
      sets = Math.max(1, Math.round(sets * DELOAD.setFactor));
      if (hasLoad(ex)) kg = roundLoad(kg * DELOAD.loadFactor, ex);
      rir = Math.min(4, rir + DELOAD.rirDelta);
      reps = slot.repMin;
    } else {
      sets = Math.max(slot.role === 'accessory' ? 1 : 2, sets + adj.setDelta);
      if (hasLoad(ex) && adj.loadFactor !== 1) kg = roundLoad(kg * adj.loadFactor, ex);
      rir = Math.min(4, rir + adj.rirDelta);
    }
    // Si el freno está activo, nunca se sube carga respecto a la última vez.
    if (brake.active && p.last && kg > p.last.kg) kg = p.last.kg;
    return {
      uid: uid('blk'), slotUid: slot.uid, exerciseId: slot.exerciseId, pattern: slot.pattern, role: slot.role, ss: slot.ss,
      rest: slot.rest,
      target: { sets, repMin: slot.repMin, repMax: slot.repMax, rir, kg, reps },
      prescription: { reason: p.reason, last: p.last, plannedKg: p.kg },
      warmupPlan: warmupPlan(ex, kg, slot.role),
      sets: [], pain: null, status: 'pending',
    };
  });

  return {
    id: uid('ses'), startedAt: Date.now(), endedAt: null, dayIndex, dayName: day.name,
    bodyweight: state.profile?.bodyweight ?? 0,
    readiness, adjustments, brake, deload, blocks, cursor: 0, variant: override?.kind ?? 'plan', painZones, painSwaps: cared.swaps,
  };
}

// Siguiente serie que toca en un bloque: valores pre-rellenados.
export function nextSetDefaults(block) {
  const ws = workingSets(block);
  const last = ws[ws.length - 1];
  return {
    kg: last ? last.kg : block.target.kg,
    reps: block.target.reps,
    rir: block.target.rir,
  };
}

export function blockComplete(block) {
  return block.status !== 'pending' || workingSets(block).length >= block.target.sets;
}

// Elige el siguiente bloque teniendo en cuenta superseries.
export function nextCursor(session, fromIndex) {
  const blocks = session.blocks;
  const cur = blocks[fromIndex];
  if (cur?.ss) {
    const group = blocks.map((b, i) => [b, i]).filter(([b]) => b.ss === cur.ss);
    const pos = group.findIndex(([, i]) => i === fromIndex);
    for (let k = 1; k <= group.length; k++) {
      const [b, i] = group[(pos + k) % group.length];
      if (!blockComplete(b)) return i;
    }
  } else if (cur && !blockComplete(cur)) {
    return fromIndex;
  }
  for (let i = 0; i < blocks.length; i++) {
    const j = (fromIndex + 1 + i) % blocks.length;
    if (!blockComplete(blocks[j])) return j;
  }
  return -1;
}

// Descanso tras una serie: corto si toca el compañero de superserie.
export function restAfterSet(session, blockIndex, nextIndex, scale = 1) {
  const b = session.blocks[blockIndex];
  if (b.ss && nextIndex !== -1 && nextIndex !== blockIndex && session.blocks[nextIndex]?.ss === b.ss) {
    // Si el compañero aún no ha hecho esta ronda, transición breve.
    const mine = workingSets(b).length;
    const partner = workingSets(session.blocks[nextIndex]).length;
    if (partner < mine) return 20;
  }
  return Math.round(b.rest * scale);
}

export function summarize(session, previousSessions) {
  const bw = session.bodyweight;
  const records = [];
  for (const b of session.blocks) {
    const best = blockBestE1rm(b, bw);
    const prev = bestE1rm(previousSessions, b.exerciseId, bw);
    if (best && prev && best > prev) records.push({ exerciseId: b.exerciseId, value: best, prev });
  }
  const hardSets = session.blocks.reduce((a, b) => a + workingSets(b).filter((s) => (s.rir ?? 4) <= 4).length, 0);
  const minutes = Math.max(1, Math.round(((session.endedAt ?? Date.now()) - session.startedAt) / 60000));
  return { tonnage: tonnage(session, bw), hardSets, minutes, records };
}

// Cierra la sesión y la añade al historial.
export function finishSession(state) {
  const s = state.active;
  if (!s) return null;
  s.endedAt = Date.now();
  for (const b of s.blocks) if (b.status === 'pending') b.status = workingSets(b).length ? 'done' : 'skipped';
  const summary = summarize(s, state.sessions);
  s.summary = summary;
  state.sessions.push(s);
  state.active = null;
  if (state.plan) state.plan.nextDay = (s.dayIndex + 1) % state.plan.days.length;
  return summary;
}
