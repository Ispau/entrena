// Guía visual: músculos implicados y animación de cada ejercicio.
//   anim   arquetipo de movimiento (ver ui/anim.js)
//   impl   implemento dibujado: barbell · dumbbell · kettlebell · cable · band · machine · none
//   prop   soporte: bench · incline · floor · box · bar · dip · rack
//   p / s  músculos principales / secundarios

export const MUSCLES = {
  pecho: 'Pectoral', deltoide_ant: 'Deltoides anterior', deltoide_lat: 'Deltoides lateral', deltoide_post: 'Deltoides posterior',
  triceps: 'Tríceps', biceps: 'Bíceps', antebrazo: 'Antebrazo y agarre', dorsal: 'Dorsal ancho', trapecio: 'Trapecio',
  espalda_media: 'Romboides y espalda media', erectores: 'Erectores espinales', abdomen: 'Recto abdominal', oblicuos: 'Oblicuos',
  gluteo: 'Glúteos', cuadriceps: 'Cuádriceps', isquios: 'Isquiotibiales', aductores: 'Aductores', gemelos: 'Gemelos',
};

const M = (anim, impl, p, s = [], prop) => ({ anim, impl, p, s, prop });

export const MEDIA = {
  press_banca:               M('bench_press', 'barbell', ['pecho'], ['triceps', 'deltoide_ant'], 'bench'),
  press_mancuernas:          M('bench_press', 'dumbbell', ['pecho'], ['triceps', 'deltoide_ant'], 'bench'),
  floor_press:               M('floor_press', 'barbell', ['pecho', 'triceps'], ['deltoide_ant'], 'floor'),
  floor_press_mancuernas:    M('floor_press', 'dumbbell', ['pecho', 'triceps'], ['deltoide_ant'], 'floor'),
  press_inclinado_mancuernas:M('incline_press', 'dumbbell', ['pecho', 'deltoide_ant'], ['triceps'], 'incline'),
  press_maquina:             M('chest_press', 'machine', ['pecho'], ['triceps', 'deltoide_ant']),
  flexiones:                 M('pushup', 'none', ['pecho', 'triceps'], ['deltoide_ant', 'abdomen'], 'floor'),
  fondos:                    M('dips', 'none', ['pecho', 'triceps'], ['deltoide_ant'], 'dip'),

  press_militar:             M('ohp', 'barbell', ['deltoide_ant', 'triceps'], ['deltoide_lat', 'trapecio', 'abdomen']),
  press_hombro_mancuernas:   M('ohp', 'dumbbell', ['deltoide_ant', 'triceps'], ['deltoide_lat', 'trapecio']),
  press_landmine:            M('landmine', 'barbell', ['deltoide_ant', 'pecho'], ['triceps', 'oblicuos']),
  pike_pushup:               M('pike', 'none', ['deltoide_ant', 'triceps'], ['trapecio', 'pecho'], 'floor'),
  elevaciones_laterales:     M('lateral_raise', 'dumbbell', ['deltoide_lat'], ['trapecio']),

  remo_barra:                M('row_bent', 'barbell', ['dorsal', 'espalda_media'], ['biceps', 'deltoide_post', 'erectores']),
  remo_mancuerna:            M('row_bent', 'dumbbell', ['dorsal', 'espalda_media'], ['biceps', 'deltoide_post']),
  remo_pecho_apoyado:        M('row_supported', 'dumbbell', ['espalda_media', 'dorsal'], ['deltoide_post', 'biceps'], 'incline'),
  remo_polea:                M('row_seated', 'cable', ['dorsal', 'espalda_media'], ['biceps', 'deltoide_post']),
  remo_invertido:            M('inverted_row', 'none', ['espalda_media', 'dorsal'], ['biceps', 'abdomen'], 'rack'),
  remo_banda:                M('row_seated', 'band', ['espalda_media', 'dorsal'], ['biceps']),
  face_pull:                 M('face_pull', 'cable', ['deltoide_post', 'espalda_media'], ['trapecio']),

  dominadas:                 M('pullup', 'none', ['dorsal'], ['biceps', 'espalda_media', 'antebrazo'], 'bar'),
  dominada_supina:           M('pullup', 'none', ['dorsal', 'biceps'], ['espalda_media', 'antebrazo'], 'bar'),
  dominada_asistida:         M('pullup', 'band', ['dorsal'], ['biceps', 'espalda_media'], 'bar'),
  jalon_polea:               M('pulldown', 'cable', ['dorsal'], ['biceps', 'espalda_media']),
  jalon_banda:               M('pulldown_kneel', 'band', ['dorsal'], ['biceps']),
  pullover_mancuerna:        M('pullover', 'dumbbell', ['dorsal', 'pecho'], ['triceps'], 'bench'),

  sentadilla_trasera:        M('squat', 'barbell', ['cuadriceps', 'gluteo'], ['aductores', 'erectores'], 'rack'),
  sentadilla_frontal:        M('front_squat', 'barbell', ['cuadriceps'], ['gluteo', 'abdomen'], 'rack'),
  sentadilla_caja:           M('box_squat', 'barbell', ['gluteo', 'cuadriceps'], ['isquios', 'erectores'], 'box'),
  sentadilla_goblet:         M('goblet_squat', 'dumbbell', ['cuadriceps', 'gluteo'], ['abdomen', 'aductores']),
  prensa:                    M('leg_press', 'machine', ['cuadriceps', 'gluteo'], ['aductores']),
  bulgara:                   M('split_squat', 'dumbbell', ['cuadriceps', 'gluteo'], ['aductores'], 'bench'),
  zancada_atras:             M('lunge', 'dumbbell', ['cuadriceps', 'gluteo'], ['isquios']),
  step_up:                   M('step_up', 'dumbbell', ['cuadriceps', 'gluteo'], ['gemelos'], 'box'),
  sentadilla_tempo:          M('squat_bw', 'none', ['cuadriceps', 'gluteo'], ['aductores']),

  peso_muerto:               M('deadlift', 'barbell', ['gluteo', 'isquios', 'erectores'], ['cuadriceps', 'trapecio', 'antebrazo']),
  rdl:                       M('rdl', 'barbell', ['isquios', 'gluteo'], ['erectores', 'antebrazo']),
  rdl_mancuernas:            M('rdl', 'dumbbell', ['isquios', 'gluteo'], ['erectores']),
  rdl_una_pierna:            M('single_leg_rdl', 'dumbbell', ['isquios', 'gluteo'], ['erectores', 'oblicuos']),
  hip_thrust:                M('hip_thrust', 'barbell', ['gluteo'], ['isquios'], 'bench'),
  puente_gluteo:             M('glute_bridge', 'none', ['gluteo'], ['isquios'], 'floor'),
  hiperextension:            M('back_ext', 'machine', ['erectores', 'gluteo'], ['isquios']),
  curl_femoral:              M('leg_curl', 'machine', ['isquios'], ['gemelos']),
  swing_kb:                  M('swing', 'kettlebell', ['gluteo', 'isquios'], ['erectores', 'abdomen', 'antebrazo']),

  plancha:                   M('plank', 'none', ['abdomen'], ['oblicuos', 'deltoide_ant'], 'floor'),
  plancha_lateral:           M('side_plank', 'none', ['oblicuos'], ['abdomen', 'gluteo'], 'floor'),
  dead_bug:                  M('dead_bug', 'none', ['abdomen'], ['oblicuos'], 'floor'),
  pallof:                    M('pallof', 'cable', ['oblicuos', 'abdomen'], ['gluteo']),
  rueda_abdominal:           M('ab_wheel', 'none', ['abdomen'], ['dorsal', 'oblicuos'], 'floor'),

  paseo_granjero:            M('carry', 'dumbbell', ['antebrazo', 'trapecio'], ['abdomen', 'gluteo']),
  acarreo_maleta:            M('carry_one', 'dumbbell', ['oblicuos', 'antebrazo'], ['trapecio', 'abdomen']),
  acarreo_goblet:            M('carry_goblet', 'dumbbell', ['abdomen', 'biceps'], ['espalda_media']),
  gateo_oso:                 M('bear_crawl', 'none', ['abdomen', 'deltoide_ant'], ['cuadriceps', 'oblicuos'], 'floor'),
};

// Implemento según el equipamiento disponible (p. ej. goblet con kettlebell).
export function mediaFor(ex, tags) {
  const m = MEDIA[ex.id];
  if (!m) return null;
  if (m.impl === 'dumbbell' && tags && !tags.has('dumbbell')) {
    if (tags.has('kettlebell')) return { ...m, impl: 'kettlebell' };
    if (ex.eq.some((g) => g.length === 1 && g[0] === 'bodyweight')) return { ...m, impl: 'none' };
  }
  if (m.impl === 'cable' && tags && !tags.has('cable') && tags.has('band')) return { ...m, impl: 'band' };
  return m;
}
