// Análisis de técnica a partir de puntos corporales (formato MediaPipe Pose,
// 33 landmarks normalizados). Lógica pura: sin cámara ni DOM, testeable con
// poses sintéticas. Cámara de lado: se usa el lado del cuerpo más visible.

export const LM = {
  nose: 0, lShoulder: 11, rShoulder: 12, lElbow: 13, rElbow: 14, lWrist: 15, rWrist: 16,
  lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnkle: 27, rAnkle: 28, lHeel: 29, rHeel: 30, lToe: 31, rToe: 32,
};

// Ejercicios con análisis y qué tipo de movimiento usan.
const KIND_BY_ANIM = {
  squat: 'squat', front_squat: 'squat', goblet_squat: 'squat', box_squat: 'squat', squat_bw: 'squat',
  pushup: 'pushup', rdl: 'hinge', single_leg_rdl: 'hinge',
};
export const formKindFor = (anim) => KIND_BY_ANIM[anim] ?? null;

export const FORM_INFO = {
  squat: { setup: 'Pon el móvil de lado, a la altura de la cadera, a unos 2-3 metros. Que se te vea entero.', measures: 'Cuento repeticiones y mido profundidad, inclinación del tronco, ritmo de bajada y talones.' },
  pushup: { setup: 'Móvil en el suelo, de lado, a unos 2 metros. Que se vea de la cabeza a los pies.', measures: 'Cuento repeticiones y vigilo la profundidad y que la cadera no se hunda ni se eleve.' },
  hinge: { setup: 'Móvil de lado, a la altura de la cadera, a unos 2-3 metros.', measures: 'Cuento repeticiones y vigilo que la cadera vaya atrás sin convertirlo en sentadilla.' },
};

const deg = (r) => (r * 180) / Math.PI;
// Ángulo en B formado por A-B-C (0-180).
export function angle(a, b, c) {
  const v1 = [a.x - b.x, a.y - b.y], v2 = [c.x - b.x, c.y - b.y];
  const d = Math.hypot(...v1) * Math.hypot(...v2) || 1e-6;
  return deg(Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / d))));
}
// Inclinación respecto a la vertical (0 = vertical) del segmento a→b.
const fromVertical = (a, b) => deg(Math.atan2(Math.abs(b.x - a.x), Math.abs(b.y - a.y)));

function pickSide(lm) {
  const vis = (ids) => ids.reduce((s, i) => s + (lm[i]?.visibility ?? 0), 0) / ids.length;
  const left = vis([11, 13, 15, 23, 25, 27]);
  const right = vis([12, 14, 16, 24, 26, 28]);
  const s = left >= right ? 'l' : 'r';
  const g = (name) => lm[LM[`${s}${name}`]];
  return {
    vis: Math.max(left, right),
    sh: g('Shoulder'), el: g('Elbow'), wr: g('Wrist'), hip: g('Hip'), kn: g('Knee'), an: g('Ankle'), heel: g('Heel'), toe: g('Toe'),
  };
}

// Umbrales por tipo de movimiento (grados).
const CFG = {
  squat:  { metric: 'knee',  top: 158, bottom: 125, good: 110 }, // ~muslo paralelo visto de lado, con margen por el ruido del detector
  pushup: { metric: 'elbow', top: 150, bottom: 118, good: 102 }, // calibrado con detección real
  hinge:  { metric: 'hip',   top: 160, bottom: 135, good: 115 },
};

export function createAnalyzer(kind, { cueGapMs = 2500 } = {}) {
  const cfg = CFG[kind];
  if (!cfg) throw new Error(`Sin análisis para ${kind}`);
  const st = {
    reps: 0, phase: 'arriba', smooth: null, repMin: 180, repStart: 0, bottomAt: 0,
    maxLean: 0, minKnee: 180, minHipLine: 180, hipLineDir: 0, heel0: null, heelLift: 0, heelSamples: [],
    lastCueAt: -1e9, lastCue: '', goodReps: 0, lostSince: null,
  };
  const out = { reps: 0, goodReps: 0, phase: 'arriba', metric: null, status: 'buscando', cues: [], lastRep: null };

  const cue = (t, text) => {
    if (text === st.lastCue && t - st.lastCueAt < cueGapMs * 2) return;
    if (t - st.lastCueAt < cueGapMs) return;
    st.lastCue = text; st.lastCueAt = t;
    out.cues.push(text);
  };

  function evaluateRep(t) {
    const issues = [];
    if (kind === 'squat') {
      if (st.repMin > cfg.good) issues.push('Baja un poco más: muslos al menos paralelos si no hay molestia.');
      if (st.maxLean > 55) issues.push('Pecho más alto: el tronco se está inclinando demasiado.');
      if (st.bottomAt - st.repStart < 700) issues.push('Baja más lento, en unos 2 segundos.');
      if (st.heelLift > 0.035) issues.push('Mantén los talones en el suelo.');
    } else if (kind === 'pushup') {
      if (st.repMin > cfg.good) issues.push('Baja más el pecho, casi hasta el suelo.');
      if (st.minHipLine < 158) issues.push(st.hipLineDir > 0 ? 'Cadera caída: aprieta glúteos y abdomen.' : 'Cadera demasiado alta: forma una línea recta.');
    } else if (kind === 'hinge') {
      if (st.minKnee < 135) issues.push('Menos flexión de rodilla: lleva la cadera atrás, no abajo.');
      if (st.repMin > cfg.good + 15) issues.push('Baja un poco más, hasta notar tensión en los isquios.');
    }
    const good = issues.length === 0;
    st.reps += 1;
    if (good) st.goodReps += 1;
    out.lastRep = { n: st.reps, good, issues, depth: Math.round(st.repMin), tempoMs: st.bottomAt - st.repStart };
    if (issues.length) cue(t, issues[0]);
    else if (st.reps % 3 === 0) cue(t, '¡Buena técnica!');
  }

  return {
    // lm: array de 33 puntos {x, y, visibility}; t en ms.
    update(lm, t) {
      out.cues = [];
      if (!lm || lm.length < 33) { out.status = 'sin_persona'; return out; }
      const p = pickSide(lm);
      if (p.vis < 0.5) {
        out.status = 'poco_visible';
        if (st.lostSince === null) st.lostSince = t;
        if (t - st.lostSince > 2500) cue(t, 'Colócate de lado y que se te vea entero.');
        return out;
      }
      st.lostSince = null;
      out.status = 'ok';
      const raw = cfg.metric === 'knee' ? angle(p.hip, p.kn, p.an) : cfg.metric === 'elbow' ? angle(p.sh, p.el, p.wr) : angle(p.sh, p.hip, p.kn);
      st.smooth = st.smooth === null ? raw : st.smooth * 0.55 + raw * 0.45;
      const m = st.smooth;
      out.metric = Math.round(m);
      // Referencia del talón respecto a la punta del pie (robusto a que el móvil se mueva).
      if (st.heel0 === null && p.heel && p.toe && st.phase === 'arriba') {
        st.heelSamples.push(p.heel.y - p.toe.y);
        if (st.heelSamples.length >= 10) st.heel0 = st.heelSamples.sort((a, b) => a - b)[5];
      }

      // Métricas acumuladas durante la repetición
      if (st.phase !== 'arriba') {
        st.repMin = Math.min(st.repMin, m);
        if (kind === 'squat') {
          st.maxLean = Math.max(st.maxLean, fromVertical(p.hip, p.sh));
          if (p.heel && p.toe && st.heel0 !== null) st.heelLift = Math.max(st.heelLift, st.heel0 - (p.heel.y - p.toe.y));
        }
        if (kind === 'pushup') {
          const line = angle(p.sh, p.hip, p.an);
          if (line < st.minHipLine) {
            st.minHipLine = line;
            // ¿Cadera por debajo de la línea hombro-tobillo? (y crece hacia abajo)
            const yLine = p.sh.y + ((p.hip.x - p.sh.x) / ((p.an.x - p.sh.x) || 1e-6)) * (p.an.y - p.sh.y);
            st.hipLineDir = p.hip.y > yLine ? 1 : -1;
          }
        }
        if (kind === 'hinge') st.minKnee = Math.min(st.minKnee, angle(p.hip, p.kn, p.an));
      }

      // Máquina de estados con histéresis
      if (st.phase === 'arriba' && m < cfg.top - 8) {
        st.phase = 'bajando'; st.repStart = t; st.repMin = m; st.maxLean = 0; st.minKnee = 180; st.minHipLine = 180; st.heelLift = 0;
      } else if (st.phase === 'bajando' && m < cfg.bottom) {
        st.phase = 'abajo'; st.bottomAt = t;
      } else if (st.phase === 'abajo' && m < st.repMin + 0.5) {
        st.bottomAt = t; // sigue bajando
      } else if (st.phase === 'abajo' && m > cfg.top) {
        st.phase = 'arriba';
        evaluateRep(t);
      } else if (st.phase === 'bajando' && m > cfg.top) {
        st.phase = 'arriba'; // amago sin llegar abajo: no cuenta
      }
      out.reps = st.reps; out.goodReps = st.goodReps; out.phase = st.phase;
      return out;
    },
  };
}
