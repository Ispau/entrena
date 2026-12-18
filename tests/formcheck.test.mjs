// Tests del análisis de técnica con poses sintéticas generadas por el propio
// solver anatómico (las mismas que se ven en las animaciones).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHETYPES, solve, poseAt } from '../src/ui/anim.js';
import { createAnalyzer, formKindFor } from '../src/core/formcheck.js';

// Pose 2D → 33 landmarks normalizados estilo MediaPipe (cámara de lado).
function landmarks(pose, { vis = 0.95, hipDrop = 0 } = {}) {
  const s = solve(pose);
  const n = (p, dy = 0) => ({ x: p[0] / 240, y: (p[1] + dy + 44) / 214, visibility: vis });
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }));
  const heel = [s.a1[0] - 4, s.a1[1] + 2];
  Object.assign(lm, {
    0: n(s.head), 11: n(s.sh), 13: n(s.e1), 15: n(s.w1), 23: n(s.hip, hipDrop), 25: n(s.k1), 27: n(s.a1), 29: n(heel), 31: n(s.toe1),
  });
  for (const i of [12, 14, 16, 24, 26, 28, 30, 32]) lm[i] = { ...lm[i - 1], visibility: 0.3 };
  return lm;
}

// Simula `reps` repeticiones a 30 fps: bajada en downMs, subida en upMs.
function run(kind, archName, { reps = 3, downMs = 2000, upMs = 1000, kMax = 1, ...lmOpts } = {}) {
  const arch = ARCHETYPES[archName];
  const a = createAnalyzer(kind);
  const cues = [];
  let t = 0, last;
  const frame = (k) => {
    last = a.update(landmarks(poseAt(arch, k), lmOpts), t);
    cues.push(...last.cues);
    t += 1000 / 30;
  };
  for (let i = 0; i < 15; i++) frame(0);
  for (let r = 0; r < reps; r++) {
    for (let f = 0; f <= downMs / 33; f++) frame((f / (downMs / 33)) * kMax);
    for (let f = 0; f < 8; f++) frame(kMax);
    for (let f = 0; f <= upMs / 33; f++) frame(kMax * (1 - f / (upMs / 33)));
    for (let f = 0; f < 15; f++) frame(0);
  }
  return { ...last, cues };
}

test('qué ejercicios tienen análisis', () => {
  assert.equal(formKindFor('squat'), 'squat');
  assert.equal(formKindFor('pushup'), 'pushup');
  assert.equal(formKindFor('rdl'), 'hinge');
  assert.equal(formKindFor('bench_press'), null);
});

test('sentadilla: cuenta repeticiones buenas sin falsas alarmas', () => {
  const r = run('squat', 'squat');
  assert.equal(r.reps, 3);
  assert.equal(r.goodReps, 3, r.cues.join(' | '));
});

test('sentadilla: detecta poca profundidad y bajada rápida', () => {
  const shallow = run('squat', 'squat', { kMax: 0.38 });
  assert.equal(shallow.reps, 3);
  assert.ok(shallow.cues.some((c) => c.includes('Baja un poco más')), shallow.cues.join(' | '));
  const fast = run('squat', 'squat', { downMs: 450, upMs: 450 });
  assert.equal(fast.reps, 3);
  assert.ok(fast.cues.some((c) => c.includes('más lento')), fast.cues.join(' | '));
});

test('flexiones: cuenta y detecta cadera caída', () => {
  const ok = run('pushup', 'pushup');
  assert.equal(ok.reps, 3);
  assert.equal(ok.goodReps, 3, ok.cues.join(' | '));
  const sag = run('pushup', 'pushup', { hipDrop: 14 });
  assert.ok(sag.cues.some((c) => c.includes('Cadera caída')), sag.cues.join(' | '));
});

test('peso muerto rumano: cuenta y detecta que se convierte en sentadilla', () => {
  const ok = run('hinge', 'rdl');
  assert.equal(ok.reps, 3);
  assert.equal(ok.goodReps, 3, ok.cues.join(' | '));
  const squatty = run('hinge', 'squat');
  assert.ok(squatty.cues.some((c) => c.includes('rodilla')), squatty.cues.join(' | '));
});

test('si no se ve bien a la persona, lo avisa y no cuenta', () => {
  const r = run('squat', 'squat', { vis: 0.3 });
  assert.equal(r.reps, 0);
  assert.ok(r.cues.some((c) => c.includes('de lado')));
});
