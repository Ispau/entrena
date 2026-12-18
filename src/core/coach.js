// Capa del entrenador: convierte decisiones del motor en mensajes humanos.
// Tono: cercano, sereno, técnico pero claro, firme contra el ego-lifting.
// Todo es determinista y local; un proveedor de IA externo es opcional.

import { EX_BY_ID, PATTERNS } from './exercises.js';
import { DAY_MS, isTimed, hasLoad, recentPain, isStagnant, deloadSuggestion, workingSets } from './engine.js';
import { weekStart, sessionsInWeek, hardSetsByPattern, volumeLandmarks, adherence } from './stats.js';

export const fmtKg = (kg) => (Math.round(kg * 100) / 100).toLocaleString('es-ES', { maximumFractionDigits: 2 });
export const unitOf = (ex) => (isTimed(ex) ? 's' : 'reps');

export function targetLabel(t, ex) {
  const range = t.repMin === t.repMax ? `${t.repMin}` : `${t.repMin}-${t.repMax}`;
  return `${t.sets}×${range}${isTimed(ex) ? ' s' : ''} @ RIR ${t.rir >= 4 ? '4+' : t.rir}`;
}

const loadText = (ex, kg) => {
  if (!hasLoad(ex)) return '';
  if (ex.load === 'bw') return kg > 0 ? `+${fmtKg(kg)} kg` : 'peso corporal';
  return `${fmtKg(kg)} kg`;
};

const perfText = (ex, kg, reps, rir) => {
  const l = loadText(ex, kg);
  const r = isTimed(ex) ? `${reps} s` : `${reps}`;
  return `${l ? `${l} × ` : ''}${r}${rir !== undefined && !isTimed(ex) ? ` (RIR ${rir >= 4 ? '4+' : rir})` : ''}`;
};

// Micro-nota que precede a cada ejercicio.
export function exerciseNote(block, state, now = Date.now()) {
  const ex = EX_BY_ID[block.exerciseId];
  const { reason, last } = block.prescription ?? {};
  const t = block.target;
  const lines = [];

  const pain = recentPain(state.painLog, block.exerciseId, now);
  if (pain && pain.level >= 3) {
    const days = Math.max(1, Math.round((now - pain.date) / DAY_MS));
    lines.push(`Hace ${days} ${days === 1 ? 'día' : 'días'} marcaste molestia ${pain.level}/10${pain.zoneName ? ` en ${pain.zoneName}` : ''} aquí. Empieza con tempo controlado y escucha la articulación.`);
  }

  switch (reason) {
    case 'calibracion':
      lines.push(hasLoad(ex) && ex.load !== 'bw'
        ? `Primera vez con este ejercicio: calibramos. Elige una carga con la que podrías hacer unas ${t.rir} repeticiones más al terminar; con eso ajusto lo demás.`
        : `Primera vez con este ejercicio: registra lo que salga limpio, sin llegar al límite.`);
      break;
    case 'subida':
      lines.push(`La última vez hiciste ${perfText(ex, last.kg, last.reps, last.rir)} en todas las series. Toca subir: hoy ${perfText(ex, t.kg, t.reps)}. La técnica sigue mandando.`);
      break;
    case 'reps':
      lines.push(`La última vez hiciste ${perfText(ex, last.kg, last.reps, last.rir)}. Hoy buscamos ${perfText(ex, t.kg, t.reps)} con la misma limpieza técnica.`);
      break;
    case 'mantener_fallo':
      lines.push(`La última vez llegaste al fallo sin buscarlo. Repetimos ${loadText(ex, t.kg) || 'la misma variante'} y dejamos ${t.rir} en recámara de verdad.`);
      break;
    case 'bajada':
      lines.push(`La última vez te quedaste por debajo del rango. Bajamos a ${loadText(ex, t.kg)} para volver a acumular repeticiones de calidad. No es un paso atrás.`);
      break;
    case 'consolidar':
      lines.push(`Hoy consolidamos: ${perfText(ex, t.kg, t.reps)}, sin subir. Que cada repetición se parezca a la primera.`);
      break;
    case 'tope_tiempo':
      lines.push(`Ya dominas el tope de tiempo (${t.repMax} s). Si hoy sale fácil, pásate a una variante más exigente.`);
      break;
    default:
  }
  if (block.prescription?.plannedKg && t.kg < block.prescription.plannedKg && reason !== 'bajada') {
    lines.push(`Carga ajustada a tu readiness de hoy (${loadText(ex, block.prescription.plannedKg)} → ${loadText(ex, t.kg)}).`);
  }
  return lines;
}

export function setNote(block, setIndex) {
  const total = block.target.sets;
  if (setIndex === 0) return 'Primera serie: prioriza controlar la bajada en 2 segundos.';
  if (setIndex === total - 1) return 'Última serie: mismo RIR objetivo. No la conviertas en un test.';
  return null;
}

export function readinessMessage(readiness, adjustments) {
  if (adjustments.includes('deload')) {
    return { tone: 'info', title: 'Semana de descarga', body: 'Hoy hacemos la mitad de series, un 10 % menos de carga y más margen. Descargar no es perder: es lo que permite volver a subir.' };
  }
  if (readiness.level === 'baja') {
    const why = [];
    if (readiness.sleep <= 2) why.push('dormiste poco');
    if (readiness.energy <= 2) why.push('vas con poca energía');
    if (readiness.doms <= 2) why.push('tienes agujetas fuertes');
    return { tone: 'warn', title: 'Hoy ajustamos la sesión', body: `${cap(why.join(', ') || 'tu readiness está bajo')}. Quito una serie por ejercicio, bajo la carga un 7 % y te pido una repetición más en recámara. Entrenar bien hoy es entrenar con cabeza.` };
  }
  if (readiness.level === 'media') {
    return { tone: 'info', title: 'Readiness normal-bajo', body: 'Mantengo las cargas y quito una serie por ejercicio. Mismo estímulo de calidad, menos fatiga acumulada.' };
  }
  return { tone: 'ok', title: 'Buen día para entrenar', body: 'Todo en orden: sesión completa según el plan. Calidad antes que ego.' };
}

export function careMessage(session, exName, zoneLabel) {
  if (!session.painSwaps?.length) return null;
  const zones = [...new Set(session.painSwaps.map((s) => zoneLabel(s.zone)))].join(' y ');
  const lines = session.painSwaps.map((s) => (s.to ? `${exName(s.from)} → ${exName(s.to)}` : `${exName(s.from)}: fuera hoy, no hay alternativa que no cargue esa zona`));
  return { tone: 'info', title: `Hoy cuido tu ${zones}`, body: `${lines.join('. ')}. Si la molestia sube durante la sesión, márcala en el ejercicio.` };
}

export function brakeMessage(brake) {
  if (!brake?.active) return null;
  const sleep = brake.lowReadiness ? ' y hoy reportaste un readiness bajo' : '';
  return { tone: 'warn', title: 'Freno protector', body: `Llevas ${brake.streak} sesiones al límite${sleep}. Hoy consolidamos cargas: el músculo crece cuando se recupera, no cuando se castiga.` };
}

export function bigJumpMessage(ex, targetKg, kg) {
  return `Ese salto (${fmtKg(targetKg)} → ${fmtKg(kg)} kg) va más allá de lo que tu historial justifica. Si de verdad sale fácil, el sistema subirá la carga la próxima vez. Hoy, mejor ${fmtKg(targetKg)} kg con técnica limpia.`;
}

export function failureMessage(block) {
  if ((block.target.rir ?? 2) === 0) return null;
  return 'Esa serie llegó al fallo y no lo buscábamos. En la siguiente quita peso o para antes: el progreso viene de la constancia, no de vaciar el depósito.';
}

export function painMessage(level, ex) {
  if (level <= 2) return { zone: 'verde', title: 'Molestia leve', body: 'Puedes continuar. Añado una serie de aproximación extra para que la articulación entre en calor antes de las series efectivas.' };
  if (level <= 4) return { zone: 'ambar', title: 'Ajustamos la técnica', body: 'Prueba tempo controlado (3 s de bajada, 1 s de pausa) y reduce un poco el rango. Si sigue molestando, cambia con un toque a una variante equivalente:' };
  return { zone: 'rojo', title: 'Ejercicio bloqueado', body: `Con un ${level}/10 no seguimos con ${ex.name.toLowerCase()} hoy. Lo bloqueo por seguridad. Te propongo movilidad suave para la zona o un accesorio que no la cargue. Si el dolor persiste o es agudo, consulta con un profesional sanitario.` };
}

export function recordMessage(rec, ex) {
  if (rec.type === 'e1rm') return `Récord de e1RM en ${ex.name}: ${fmtKg(rec.value)} kg (antes ${fmtKg(rec.prev)}).`;
  return `Récord de repeticiones: ${rec.value} reps con ${fmtKg(rec.kg)} kg en ${ex.name} (antes ${rec.prev}).`;
}

// Mensaje de cierre: celebración inteligente, sin artificios.
export function closingMessages(summary, state, session, now = Date.now()) {
  const out = [];
  for (const r of summary.records) {
    out.push({ tone: 'ok', text: `Nuevo e1RM en ${EX_BY_ID[r.exerciseId].name}: ${fmtKg(r.value)} kg (antes ${fmtKg(r.prev)}). Es fuerza real, aunque no hayas levantado un máximo.` });
  }
  const done = sessionsInWeek(state.sessions, weekStart(now)).length;
  const target = state.profile?.days ?? 3;
  if (done === target) out.push({ tone: 'ok', text: `Semana completa: ${done} de ${target} sesiones. La constancia es el factor que más pesa.` });
  else if (done < target) out.push({ tone: 'info', text: `Llevas ${done} de ${target} sesiones esta semana.` });

  const failures = session.blocks.reduce((a, b) => a + workingSets(b).filter((s) => s.rir === 0 && b.target.rir > 0).length, 0);
  if (failures >= 2) out.push({ tone: 'warn', text: `Hoy hubo ${failures} series al fallo sin buscarlo. La próxima sesión mantendré esas cargas para consolidar.` });

  const blocked = session.blocks.filter((b) => b.status === 'blocked');
  if (blocked.length) out.push({ tone: 'warn', text: `Bloqueaste ${blocked.map((b) => EX_BY_ID[b.exerciseId].name).join(', ')} por dolor. Lo tendré en cuenta la próxima vez.` });

  if (!summary.records.length && !failures && !blocked.length) out.push({ tone: 'info', text: 'Sesión limpia y dentro de lo previsto. Así se progresa: sin dramas.' });
  return out;
}

export function greeting(state, now = Date.now()) {
  const last = state.sessions[state.sessions.length - 1];
  if (!last) return 'Primera sesión. Hoy no se trata de batir nada: calibramos cargas y aprendemos los movimientos.';
  const days = Math.floor((now - last.startedAt) / DAY_MS);
  if (days >= 10) return `Han pasado ${days} días desde tu última sesión. Volvemos con calma: las cargas se recuperan rápido si no las forzamos.`;
  if (days === 0) return 'Ya entrenaste hoy. Si vas a hacer otra sesión, que sea porque te recuperas bien, no por culpa.';
  return `Última sesión: ${last.dayName}, hace ${days} ${days === 1 ? 'día' : 'días'}.`;
}

// ── Análisis semanal determinista ───────────────────────────────────
export function weeklyReport(state, now = Date.now()) {
  const items = [];
  const goal = state.profile?.goal ?? 'hipertrofia';
  const target = state.profile?.days ?? 3;
  const bw = state.profile?.bodyweight;
  const ws = weekStart(now);
  const week = sessionsInWeek(state.sessions, ws);
  const prevWeek = sessionsInWeek(state.sessions, weekStart(ws - DAY_MS));
  const { streak } = adherence(state.sessions, target, 12, now);

  items.push({ tone: week.length >= target ? 'ok' : 'info', text: `Esta semana: ${week.length} de ${target} sesiones${streak >= 2 ? `. Racha de ${streak} semanas completas` : ''}.` });

  const basis = week.length ? week : prevWeek;
  if (basis.length) {
    const vol = hardSetsByPattern(state.sessions, week.length ? ws : weekStart(ws - DAY_MS));
    const { low, high } = volumeLandmarks(goal);
    const under = Object.entries(vol).filter(([p, n]) => n < low && !['core', 'acarreo'].includes(p)).map(([p]) => PATTERNS[p].short);
    const over = Object.entries(vol).filter(([, n]) => n > high + 4).map(([p]) => PATTERNS[p].short);
    if (under.length && week.length >= target) items.push({ tone: 'info', text: `Volumen bajo en ${under.join(', ')} (menos de ${low} series duras). Si se repite, añadiré una serie en esos patrones.` });
    if (over.length) items.push({ tone: 'warn', text: `Volumen alto en ${over.join(', ')}. Vigila la recuperación de esas articulaciones.` });

    const ready = basis.filter((s) => s.readiness).map((s) => s.readiness.score);
    if (ready.length) {
      const avg = ready.reduce((a, b) => a + b, 0) / ready.length;
      if (avg < 2.8) items.push({ tone: 'warn', text: `Readiness medio de ${avg.toFixed(1)}/5. El sueño es el suplemento más infravalorado: intenta proteger tus horas de descanso.` });
    }
  }

  const mains = [...new Set((state.plan?.days ?? []).flatMap((d) => d.slots.filter((s) => s.role === 'main').map((s) => s.exerciseId)))];
  const stalled = mains.filter((id) => isStagnant(state.sessions, id, bw));
  if (stalled.length) items.push({ tone: 'info', text: `Sin mejora de e1RM en 3 sesiones: ${stalled.map((id) => EX_BY_ID[id].name).join(', ')}. Considera cambiar de variante o de rango de repeticiones en Plan.` });

  const deload = deloadSuggestion(state.sessions, state.plan, bw, now);
  if (deload) {
    const why = deload.reason === 'estancamiento' ? 'varios básicos estancados' : deload.reason === 'fatiga' ? 'readiness bajo sostenido' : `${deload.weeks} semanas seguidas de carga`;
    items.push({ tone: 'warn', text: `Te propongo una semana de descarga (${why}). Puedes activarla al empezar la próxima sesión.` });
  }

  const weekRecords = week.flatMap((s) => s.summary?.records ?? []);
  if (weekRecords.length) items.push({ tone: 'ok', text: `${weekRecords.length} ${weekRecords.length === 1 ? 'récord' : 'récords'} de e1RM esta semana.` });
  if (items.length === 1 && !state.sessions.length) items.push({ tone: 'info', text: 'Cuando completes tus primeras sesiones verás aquí el análisis de la semana.' });
  return items;
}

// Gancho para un análisis con IA externa. Si no hay proveedor, no hay red o
// falla, devuelve el análisis local: la app nunca depende de la conexión.
export async function weeklyReportWithAI(state, provider, now = Date.now()) {
  const local = weeklyReport(state, now);
  if (!provider || (typeof navigator !== 'undefined' && navigator.onLine === false)) return { source: 'local', items: local };
  try {
    const items = await Promise.race([
      provider(state, local),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000)),
    ]);
    return Array.isArray(items) && items.length ? { source: 'ia', items } : { source: 'local', items: local };
  } catch {
    return { source: 'local', items: local };
  }
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
