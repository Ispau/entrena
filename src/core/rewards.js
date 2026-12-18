// Recompensas con sentido: logros por constancia, fuerza real, volumen movido y
// por entrenar con cabeza. Nada de puntos vacíos: cada logro refleja algo que
// de verdad hace progresar. Lógica pura, calculada a partir del historial.

import { workingSets, tonnage } from './engine.js';
import { adherence } from './stats.js';

export const CATEGORY = {
  constancia: { name: 'Constancia', color: '#5B93FF' },
  fuerza: { name: 'Fuerza', color: '#FF6A45' },
  volumen: { name: 'Volumen', color: '#F2C230' },
  cabeza: { name: 'Con cabeza', color: '#3DBE7A' },
};

// Estadísticas agregadas del historial.
export function rewardStats(sessions, targetDays = 3, now = Date.now()) {
  const exercises = new Set();
  let ton = 0, records = 0, smart = 0, clean = 0, listened = 0;
  for (const s of sessions) {
    ton += s.summary?.tonnage ?? tonnage(s, s.bodyweight);
    records += s.summary?.records?.length ?? 0;
    for (const b of s.blocks ?? []) if (workingSets(b).length) exercises.add(b.exerciseId);
    if (s.readiness && s.readiness.level !== 'alta') smart++;
    const failed = (s.blocks ?? []).some((b) => workingSets(b).some((x) => x.rir === 0 && (b.target?.rir ?? 2) > 0));
    if (!failed && (s.blocks ?? []).some((b) => workingSets(b).length)) clean++;
    if ((s.blocks ?? []).some((b) => b.status === 'blocked' || (b.pain ?? 0) >= 3)) listened++;
  }
  const { rows } = adherence(sessions, targetDays, 52, now);
  let best = 0, run = 0;
  for (const r of rows) { if (r.done >= r.target) { run++; best = Math.max(best, run); } else if (!r.current) run = 0; }
  return { sessions: sessions.length, tonnage: ton, records, smart, clean, listened, exercises: exercises.size, bestStreak: best };
}

const A = (id, cat, title, desc, metric, goal, badge) => ({ id, cat, title, desc, metric, goal, badge });

export const ACHIEVEMENTS = [
  A('ses1', 'constancia', 'La primera piedra', 'Completa tu primera sesión.', 'sessions', 1, '1'),
  A('ses5', 'constancia', 'Ya es costumbre', 'Completa 5 sesiones.', 'sessions', 5, '5'),
  A('ses10', 'constancia', 'Diez de diez', 'Completa 10 sesiones.', 'sessions', 10, '10'),
  A('ses25', 'constancia', 'Un cuarto de cien', 'Completa 25 sesiones.', 'sessions', 25, '25'),
  A('ses50', 'constancia', 'Medio centenar', 'Completa 50 sesiones.', 'sessions', 50, '50'),
  A('ses100', 'constancia', 'Centenario', 'Completa 100 sesiones.', 'sessions', 100, '100'),
  A('rac2', 'constancia', 'Dos semanas en pie', 'Cumple tu objetivo semanal 2 semanas seguidas.', 'bestStreak', 2, '2s'),
  A('rac4', 'constancia', 'Un mes sin fallar', 'Cumple tu objetivo semanal 4 semanas seguidas.', 'bestStreak', 4, '4s'),
  A('rac8', 'constancia', 'Dos meses de hierro', 'Cumple tu objetivo semanal 8 semanas seguidas.', 'bestStreak', 8, '8s'),
  A('rac12', 'constancia', 'Un trimestre entero', 'Cumple tu objetivo semanal 12 semanas seguidas.', 'bestStreak', 12, '12s'),
  A('rec1', 'fuerza', 'Primer récord', 'Mejora por primera vez tu fuerza estimada en un ejercicio.', 'records', 1, '1'),
  A('rec10', 'fuerza', 'Diez récords', 'Suma 10 récords de fuerza estimada.', 'records', 10, '10'),
  A('rec25', 'fuerza', 'Coleccionista de récords', 'Suma 25 récords de fuerza estimada.', 'records', 25, '25'),
  A('ton1', 'volumen', 'Una tonelada', 'Mueve 1.000 kg en total: como levantar un coche pequeño.', 'tonnage', 1000, '1t'),
  A('ton10', 'volumen', 'Un autobús', 'Mueve 10 toneladas en total: más o menos lo que pesa un autobús urbano.', 'tonnage', 10000, '10t'),
  A('ton50', 'volumen', 'Un camión cargado', 'Mueve 50 toneladas en total.', 'tonnage', 50000, '50t'),
  A('ton100', 'volumen', 'Una locomotora', 'Mueve 100 toneladas en total.', 'tonnage', 100000, '100t'),
  A('rep15', 'volumen', 'Repertorio', 'Entrena 15 ejercicios distintos.', 'exercises', 15, '15'),
  A('cab1', 'cabeza', 'Entrenar con cabeza', 'Entrena un día de poca energía dejando que ajuste la sesión.', 'smart', 1, '1'),
  A('cab5', 'cabeza', 'Sabes cuándo frenar', 'Cinco sesiones adaptadas a cómo llegabas.', 'smart', 5, '5'),
  A('lim5', 'cabeza', 'Técnica limpia', 'Cinco sesiones sin llegar al fallo sin buscarlo.', 'clean', 5, '5'),
  A('lim20', 'cabeza', 'Paciencia de atleta', 'Veinte sesiones sin fallos no buscados.', 'clean', 20, '20'),
  A('esc1', 'cabeza', 'Escuchaste a tu cuerpo', 'Registra una molestia y adapta el ejercicio.', 'listened', 1, '1'),
];

export function achievements(sessions, targetDays, now = Date.now()) {
  const st = rewardStats(sessions, targetDays, now);
  return ACHIEVEMENTS.map((a) => {
    const value = st[a.metric] ?? 0;
    return { ...a, value, earned: value >= a.goal, pct: Math.min(1, value / a.goal) };
  });
}

// Logros conseguidos con la última sesión.
export function newlyEarned(before, after, targetDays, now = Date.now()) {
  const was = new Set(achievements(before, targetDays, now).filter((a) => a.earned).map((a) => a.id));
  return achievements(after, targetDays, now).filter((a) => a.earned && !was.has(a.id));
}

// El siguiente logro más cercano (para motivar sin agobiar).
export function nextGoal(sessions, targetDays, now = Date.now()) {
  const list = achievements(sessions, targetDays, now).filter((a) => !a.earned && a.metric !== 'listened' && a.metric !== 'smart');
  if (!list.length) return null;
  list.sort((a, b) => b.pct - a.pct || a.goal - b.goal);
  const a = list[0];
  const left = a.goal - a.value;
  const unit = { sessions: left === 1 ? 'sesión' : 'sesiones', bestStreak: left === 1 ? 'semana completa' : 'semanas completas', records: left === 1 ? 'récord' : 'récords', tonnage: 'kg', exercises: left === 1 ? 'ejercicio nuevo' : 'ejercicios nuevos', clean: left === 1 ? 'sesión limpia' : 'sesiones limpias' }[a.metric];
  const amount = a.metric === 'tonnage' ? Math.ceil(left).toLocaleString('es-ES') : left;
  return { ...a, left, text: `Te ${left === 1 ? 'falta' : 'faltan'} ${amount} ${unit} para «${a.title}».` };
}

// Ánimos durante la sesión: variados, breves y ligados a lo que acaba de pasar.
const CHEERS = ['Buena serie.', 'Así se construye.', 'Limpia y controlada.', 'Eso es trabajo de calidad.', 'Cada serie cuenta.', 'Muy bien, sigue así.', 'Constante y seguro: así se progresa.'];

export function cheerFor({ block, set, session, setsDone, totalSets }) {
  const ws = workingSets(block);
  const exDone = ws.length >= block.target.sets;
  const half = Math.ceil(totalSets / 2);
  if (setsDone === half && totalSets >= 6) return { text: 'Mitad de la sesión hecha. Vas muy bien.' };
  if (exDone) {
    const left = session.blocks.filter((b) => b.status === 'pending' && workingSets(b).length < b.target.sets).length;
    if (left === 1) return { text: 'Ejercicio terminado. Queda el último: termina fuerte.' };
    if (left === 0) return { text: '¡Último ejercicio terminado! Gran sesión.' };
    return { text: 'Ejercicio terminado. ¡Uno menos!' };
  }
  if (set.rir === 0 && (block.target.rir ?? 2) > 0) return null; // ahí habla el freno protector
  return { text: CHEERS[(setsDone * 3 + ws.length) % CHEERS.length] };
}
