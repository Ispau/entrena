// Métricas de progreso: adherencia, volumen por patrón, e1RM y tonelaje.

import { EX_BY_ID, PATTERNS } from './exercises.js';
import { DAY_MS, workingSets, blockBestE1rm, tonnage, isTimed } from './engine.js';

// Lunes 00:00 local de la semana de `ts`.
export function weekStart(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7; // 0 = lunes
  d.setDate(d.getDate() - dow);
  return d.getTime();
}

export function sessionsInWeek(sessions, ws) {
  const we = ws + 7 * DAY_MS;
  return sessions.filter((s) => s.startedAt >= ws && s.startedAt < we);
}

// Series duras (RIR ≤ 4) por patrón en una semana.
export function hardSetsByPattern(sessions, ws) {
  const out = Object.fromEntries(Object.keys(PATTERNS).map((p) => [p, 0]));
  for (const s of sessionsInWeek(sessions, ws)) for (const b of s.blocks) {
    const n = workingSets(b).filter((x) => (x.rir ?? 4) <= 4).length;
    if (out[b.pattern] !== undefined) out[b.pattern] += n;
  }
  return out;
}

// Adherencia de las últimas `weeks` semanas: sesiones hechas vs. objetivo.
export function adherence(sessions, targetDays, weeks = 8, now = Date.now()) {
  const current = weekStart(now);
  const rows = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const ws = current - i * 7 * DAY_MS;
    // Corrige cambios de horario: recalcula el lunes real.
    const w = weekStart(ws + 12 * 3600 * 1000);
    rows.push({ weekStart: w, done: sessionsInWeek(sessions, w).length, target: targetDays, current: i === 0 });
  }
  // Racha de semanas completas (sin contar la actual si aún está en curso).
  let streak = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (r.current && r.done < r.target) continue;
    if (r.done >= r.target) streak++;
    else break;
  }
  return { rows, streak };
}

export function e1rmSeries(sessions, exerciseId, bodyweight) {
  const out = [];
  for (const s of sessions) for (const b of s.blocks) {
    if (b.exerciseId !== exerciseId) continue;
    const v = blockBestE1rm(b, s.bodyweight ?? bodyweight);
    if (v) out.push({ t: s.startedAt, v });
  }
  return out;
}

// Ejercicios con historial de e1RM, ordenados por frecuencia.
export function trackedExercises(sessions) {
  const counts = new Map();
  for (const s of sessions) for (const b of s.blocks) {
    const ex = EX_BY_ID[b.exerciseId];
    if (!ex || isTimed(ex) || !workingSets(b).length) continue;
    counts.set(b.exerciseId, (counts.get(b.exerciseId) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

export function recentRecords(sessions, limit = 6) {
  const out = [];
  for (let i = sessions.length - 1; i >= 0 && out.length < limit; i--) {
    for (const r of sessions[i].summary?.records ?? []) {
      out.push({ ...r, t: sessions[i].startedAt });
      if (out.length >= limit) break;
    }
  }
  return out;
}

export function tonnageSeries(sessions, bodyweight, limit = 12) {
  return sessions.slice(-limit).map((s) => ({ t: s.startedAt, v: s.summary?.tonnage ?? tonnage(s, bodyweight) }));
}

// Rangos orientativos de series duras semanales por patrón (por objetivo).
export function volumeLandmarks(goal) {
  if (goal === 'fuerza') return { low: 4, high: 10 };
  if (goal === 'salud') return { low: 3, high: 8 };
  return { low: 6, high: 14 };
}
