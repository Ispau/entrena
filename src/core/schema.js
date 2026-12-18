// Esquema de datos persistente y migraciones.
//
// Estado raíz (una sola entrada en IndexedDB, espejo en localStorage):
// {
//   version: 1,
//   profile:  { age, bodyweight, level, goal, days, minutes, equipBase, equipExtras[], injuries[], createdAt } | null,
//   plan:     { days: [{ id, name, focus, slots: [Slot] }], nextDay: 0, generatedAt },
//   sessions: [Session]            // historial completado, más reciente al final
//   active:   Session | null       // sesión en curso (sobrevive a recargas)
//   painLog:  { [exerciseId]: { level, date } }
//   settings: { sound, vibrate, restScale }
// }
//
// Slot    = { uid, exerciseId, pattern, role: 'main'|'secondary'|'accessory', sets, repMin, repMax, rir, rest, ss?: 'A' }
// Session = { id, startedAt, endedAt, dayIndex, dayName, readiness, adjustments[], blocks: [Block], notes[] }
// Block   = { uid, exerciseId, pattern, role, target: { sets, repMin, repMax, rir, kg, reps }, rest, ss?,
//             sets: [{ kg, reps, rir, warmup, at }], pain: number|null, status: 'pending'|'done'|'blocked'|'skipped',
//             swappedFrom?, warmupPlan: [{kg, reps}] }

export const SCHEMA_VERSION = 1;

export const LEVELS = { novato: 'Novato (< 1 año)', intermedio: 'Intermedio (1-3 años)', avanzado: 'Avanzado (3+ años)' };
export const GOALS = { fuerza: 'Fuerza máxima', hipertrofia: 'Hipertrofia', recomp: 'Recomposición', salud: 'Salud y longevidad' };
export const MINUTES = [30, 45, 60, 75];

export const EQUIP_BASES = {
  gym:  { name: 'Gimnasio comercial completo', tags: ['barbell', 'rack', 'bench', 'dumbbell', 'kettlebell', 'cable', 'machine', 'pullup', 'dip', 'band', 'abwheel', 'bodyweight'] },
  home: { name: 'Gimnasio en casa (barra, rack, mancuernas)', tags: ['barbell', 'rack', 'bench', 'dumbbell', 'bodyweight'] },
  db:   { name: 'Solo mancuernas y bandas', tags: ['dumbbell', 'band', 'bodyweight'] },
  bw:   { name: 'Peso corporal', tags: ['bodyweight'] },
};

// Extras que se pueden marcar encima de la base.
export const EQUIP_EXTRAS = ['pullup', 'bench', 'kettlebell', 'band', 'dip', 'abwheel'];

export function equipmentTags(profile) {
  const base = EQUIP_BASES[profile?.equipBase]?.tags ?? EQUIP_BASES.bw.tags;
  return new Set([...base, ...(profile?.equipExtras ?? []), 'bodyweight']);
}

export function defaultState() {
  return {
    version: SCHEMA_VERSION,
    profile: null,
    plan: null,
    sessions: [],
    active: null,
    painLog: {},
    settings: { sound: true, vibrate: true, restScale: 1, mode: 'simple' },
  };
}

// Cada migración recibe el estado en la versión N y devuelve la N+1.
const MIGRATIONS = {
  // 1: (s) => ({ ...s, version: 2, nuevoCampo: ... }),
};

export function migrate(raw) {
  if (!raw || typeof raw !== 'object') return defaultState();
  let s = { ...defaultState(), ...raw, settings: { ...defaultState().settings, ...(raw.settings ?? {}) } };
  let v = Number(s.version) || 1;
  while (v < SCHEMA_VERSION) {
    const step = MIGRATIONS[v];
    if (!step) break;
    s = step(s);
    v = s.version;
  }
  s.version = SCHEMA_VERSION;
  if (!Array.isArray(s.sessions)) s.sessions = [];
  if (!s.painLog || typeof s.painLog !== 'object') s.painLog = {};
  return s;
}

// Validación mínima para importaciones JSON.
export function validateImport(obj) {
  if (!obj || typeof obj !== 'object') return 'El archivo no contiene un objeto JSON.';
  if (obj.app !== 'entrena') return 'El archivo no parece una copia de Entrena.';
  if (!obj.state || !Array.isArray(obj.state.sessions)) return 'Falta el historial de sesiones.';
  return null;
}

export function uid(prefix = 'x') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
