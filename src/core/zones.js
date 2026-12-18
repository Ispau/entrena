// Mapa de zonas corporales para lesiones y molestias.
// Cada ejercicio carga unas zonas: se deducen de sus músculos principales y
// secundarios, de su patrón de movimiento y de dónde va la carga, y se suman
// las que el catálogo marca a mano. Así una molestia concreta (gemelo, abdomen,
// codo…) filtra o sustituye justo los ejercicios que la cargan.

import { EXERCISES, EX_BY_ID } from './exercises.js';
import { MEDIA } from './media.js';

export const ZONES = {
  cuello: { name: 'Cuello', group: 'Tren superior' },
  hombro: { name: 'Hombro', group: 'Tren superior' },
  codo: { name: 'Codo', group: 'Tren superior' },
  muneca: { name: 'Muñeca o mano', group: 'Tren superior' },
  espalda_alta: { name: 'Espalda alta', group: 'Tronco' },
  pecho: { name: 'Pecho', group: 'Tronco' },
  lumbar: { name: 'Zona lumbar', group: 'Tronco' },
  abdomen: { name: 'Abdomen o estómago', group: 'Tronco' },
  cadera: { name: 'Cadera o ingle', group: 'Tren inferior' },
  muslo: { name: 'Muslo (cuádriceps o isquios)', group: 'Tren inferior' },
  rodilla: { name: 'Rodilla', group: 'Tren inferior' },
  gemelo: { name: 'Gemelo o pantorrilla', group: 'Tren inferior' },
  tobillo: { name: 'Tobillo o pie', group: 'Tren inferior' },
};

export const ZONE_GROUPS = ['Tren superior', 'Tronco', 'Tren inferior'];

// Señales de alarma: no son molestias musculares y se atienden aparte.
export const RED_FLAGS = {
  pecho_opresion: { name: 'Opresión o dolor en el pecho', text: 'Para ahora mismo. Si notas opresión o dolor en el pecho, falta de aire, sudor frío o dolor que se extiende al brazo o la mandíbula, llama al 112. No sigas entrenando hoy.' },
  mareo: { name: 'Mareo o malestar general', text: 'Para y siéntate o túmbate. Bebe agua y respira tranquilo. Si el mareo no se pasa en unos minutos, o viene con dolor en el pecho, desmayo o confusión, llama al 112. Hoy no sigas entrenando.' },
};

const MUSCLE_ZONE = {
  pecho: 'pecho', dorsal: 'espalda_alta', espalda_media: 'espalda_alta', trapecio: 'espalda_alta', erectores: 'lumbar',
  abdomen: 'abdomen', oblicuos: 'abdomen', gluteo: 'cadera', cuadriceps: 'muslo', isquios: 'muslo', aductores: 'cadera',
  gemelos: 'gemelo', triceps: 'codo', biceps: 'codo', antebrazo: 'muneca',
  deltoide_ant: 'hombro', deltoide_lat: 'hombro', deltoide_post: 'hombro',
};

const BACK_LOADED = new Set(['squat', 'box_squat']);
const OVERHEAD = new Set(['ohp', 'pike']);
const STANDING_LEGS = new Set(['squat', 'front_squat', 'goblet_squat', 'box_squat', 'squat_bw', 'lunge', 'split_squat', 'step_up', 'deadlift', 'rdl', 'single_leg_rdl', 'swing', 'carry', 'carry_one', 'carry_goblet']);

function derive(ex) {
  const m = MEDIA[ex.id] ?? { p: [], s: [] };
  const load = new Set(ex.stress);   // zonas que carga de forma notable
  const primary = new Set(ex.contra); // zonas que debe evitar quien tiene lesión ahí
  for (const mu of m.p) { const z = MUSCLE_ZONE[mu]; if (z) { load.add(z); primary.add(z); } }
  for (const mu of m.s) { const z = MUSCLE_ZONE[mu]; if (z) load.add(z); }
  if (ex.pattern === 'rodilla') ['rodilla', 'cadera', 'tobillo'].forEach((z) => load.add(z));
  if (ex.pattern === 'cadera') ['cadera', 'lumbar'].forEach((z) => load.add(z));
  if (['empuje_h', 'empuje_v', 'traccion_h', 'traccion_v'].includes(ex.pattern)) load.add('codo');
  if (ex.pattern === 'core') { load.add('abdomen'); primary.add('abdomen'); }
  if (ex.pattern === 'acarreo') ['muneca', 'tobillo', 'abdomen'].forEach((z) => load.add(z));
  if (STANDING_LEGS.has(m.anim)) load.add('tobillo');
  if (BACK_LOADED.has(m.anim)) { load.add('cuello'); primary.add('cuello'); }
  if (OVERHEAD.has(m.anim)) { load.add('cuello'); }
  // Básicos pesados con barra: mucha presión abdominal (maniobra de Valsalva).
  if (ex.tier === 1 && ex.eq.some((g) => g.includes('barbell'))) { load.add('abdomen'); primary.add('abdomen'); load.add('lumbar'); }
  if (m.anim === 'lunge' || m.anim === 'split_squat' || m.anim === 'step_up') load.add('gemelo');
  return { load: [...load], primary: [...primary] };
}

const CACHE = Object.fromEntries(EXERCISES.map((e) => [e.id, derive(e)]));

// Zonas que carga un ejercicio (para molestias del día y sustituciones).
export const loadZones = (exId) => CACHE[exId]?.load ?? EX_BY_ID[exId]?.stress ?? [];
// Zonas en las que el ejercicio se evita si hay una lesión (filtro del plan).
export const contraZones = (exId) => CACHE[exId]?.primary ?? EX_BY_ID[exId]?.contra ?? [];

// Zonas que un ejercicio exige de forma principal (articulación muy cargada o
// músculo principal): se evitan al sustituir por una molestia.
const PATTERN_JOINT = { rodilla: ['rodilla'], cadera: ['cadera'] };
export const sensitiveZones = (exId) => {
  const ex = EX_BY_ID[exId];
  return [...new Set([...(ex?.stress ?? []), ...contraZones(exId), ...(PATTERN_JOINT[ex?.pattern] ?? [])])];
};

// Patrón al que recurrir si el del ejercicio no tiene alternativa sin cargar la zona.
export const FALLBACK_PATTERN = { rodilla: 'cadera', cadera: 'rodilla', empuje_v: 'empuje_h', empuje_h: 'empuje_v', traccion_v: 'traccion_h', traccion_h: 'traccion_v', core: 'acarreo', acarreo: 'core' };

export const zoneName = (z) => ZONES[z]?.name ?? z;
export const zoneNameLower = (z) => zoneName(z).toLowerCase().replace(/\s*\(.*\)/, '');

// Consejo específico por zona cuando hay molestia.
export const ZONE_TIPS = {
  cuello: 'Evita cargar la barra sobre el cuello y los movimientos por encima de la cabeza. Mantén la mirada neutra.',
  hombro: 'Reduce el rango por arriba y usa agarres neutros (palmas enfrentadas).',
  codo: 'Agarre más cómodo, sin bloquear del todo el codo, y algo menos de carga.',
  muneca: 'Prueba agarres neutros, mancuernas o apoyos sobre puños; evita doblar la muñeca hacia atrás con carga.',
  espalda_alta: 'Menos carga en remos y dominadas; prioriza escápulas estables y sin tirones.',
  pecho: 'Si es muscular, baja la carga y el rango en los empujes. Si es opresión o dolor intenso, para y pide ayuda médica.',
  lumbar: 'Evita las bisagras pesadas y la carga sobre la espalda; elige apoyos (banco, máquina) y espalda neutra.',
  abdomen: 'No bloquees la respiración con cargas pesadas (exhala al hacer fuerza). Si es un dolor agudo, con bulto o hinchazón, consulta a un médico.',
  cadera: 'Reduce la profundidad y la apertura de piernas; evita las zancadas largas hasta que se calme.',
  muslo: 'Si notas un tirón o un pinchazo, para ese ejercicio: puede ser una rotura fibrilar. Si es cargado, baja el volumen.',
  rodilla: 'Limita la profundidad, sin rebotes, y empuja con todo el pie.',
  gemelo: 'Evita saltos y apoyos de puntillas; si fue un pinchazo brusco, para y no fuerces.',
  tobillo: 'Prefiere ejercicios sentados o tumbados, y calzado estable.',
};

export const ZONE_MOBILITY = {
  cuello: ['Giros suaves de cuello: 2 × 6 por lado, sin dolor', 'Retracción de barbilla: 2 × 10'],
  codo: ['Movilidad suave de codo y antebrazo: 2 × 10', 'Isométrico suave de agarre: 3 × 20 s'],
  espalda_alta: ['Rotación torácica en cuadrupedia: 2 × 8 por lado', 'Gato-camello: 2 × 10'],
  pecho: ['Respiración lenta: 1 minuto', 'Estiramiento suave de pecho en el marco de una puerta: 2 × 20 s'],
  abdomen: ['Respiración diafragmática tumbado: 2 minutos', 'Caminar tranquilo: 5 minutos'],
  muslo: ['Caminar suave: 5 minutos', 'Estiramiento suave sin dolor: 2 × 20 s'],
  gemelo: ['Movilidad de tobillo sentado: 2 × 10', 'Caminar suave en plano: 5 minutos'],
  tobillo: ['Alfabeto con el pie, sentado: 2 vueltas', 'Movilidad de tobillo contra la pared: 2 × 8'],
  cadera: ['Movilidad de cadera 90/90: 2 × 6 por lado', 'Puente de glúteo suave: 2 × 10'],
};
