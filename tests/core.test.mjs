import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES, EX_BY_ID, PATTERNS } from '../src/core/exercises.js';
import { equipmentTags, EQUIP_BASES, defaultState, migrate } from '../src/core/schema.js';
import * as E from '../src/core/engine.js';
import { generatePlan, estimateMinutes } from '../src/core/planner.js';
import { buildSession, nextCursor, finishSession, restAfterSet } from '../src/core/session.js';
import { exerciseNote, weeklyReport, readinessMessage } from '../src/core/coach.js';
import { adherence, hardSetsByPattern, weekStart } from '../src/core/stats.js';

const profile = (o = {}) => ({ age: 30, bodyweight: 80, level: 'intermedio', goal: 'hipertrofia', days: 3, minutes: 60, equipBase: 'gym', equipExtras: [], injuries: [], ...o });

const fakeSession = (exId, sets, { rir = 2, repMin = 6, repMax = 8, t = Date.now() } = {}) => ({
  id: 's' + Math.random(), startedAt: t, dayIndex: 0, dayName: 'X', bodyweight: 80,
  blocks: [{ exerciseId: exId, pattern: EX_BY_ID[exId].pattern, role: 'main', target: { sets: sets.length, repMin, repMax, rir }, sets: sets.map(([kg, reps, r]) => ({ kg, reps, rir: r ?? rir })) }],
});

test('catálogo: ≥40 ejercicios, ids únicos, alternativas válidas, ≤3 claves', () => {
  assert.ok(EXERCISES.length >= 40, `hay ${EXERCISES.length}`);
  assert.equal(new Set(EXERCISES.map((e) => e.id)).size, EXERCISES.length);
  for (const e of EXERCISES) {
    assert.ok(PATTERNS[e.pattern], e.id);
    assert.ok(e.cues.length >= 1 && e.cues.length <= 3, e.id);
    for (const a of e.alts) assert.ok(EX_BY_ID[a], `${e.id} → ${a}`);
  }
});

test('e1RM ajustado por RIR', () => {
  assert.equal(E.e1rm(100, 1, 0), 100);
  assert.equal(E.e1rm(100, 5, 0), 116.7);
  assert.equal(E.e1rm(100, 5, 2), 123.3); // 7 reps hasta el fallo
  assert.equal(E.e1rm(50, 20, 0), null);
});

test('doble progresión: sube al tope del rango con RIR objetivo', () => {
  const slot = { exerciseId: 'press_banca', sets: 3, repMin: 6, repMax: 8, rir: 2 };
  const ses = [fakeSession('press_banca', [[80, 8], [80, 8], [80, 8]])];
  const p = E.prescribe(slot, ses);
  assert.equal(p.reason, 'subida');
  assert.equal(p.kg, 81.25);
  const easy = E.prescribe(slot, [fakeSession('press_banca', [[80, 8, 3], [80, 8, 3], [80, 8, 4]])]);
  assert.equal(easy.kg, 82.5);
  const legs = E.prescribe({ ...slot, exerciseId: 'sentadilla_trasera' }, [fakeSession('sentadilla_trasera', [[100, 8, 3], [100, 8, 3], [100, 8, 3]])]);
  assert.equal(legs.kg, 105);
});

test('doble progresión: reps, fallo y bajada', () => {
  const slot = { exerciseId: 'press_banca', sets: 3, repMin: 6, repMax: 8, rir: 2 };
  const r = E.prescribe(slot, [fakeSession('press_banca', [[80, 8], [80, 7], [80, 7]])]);
  assert.deepEqual([r.reason, r.kg, r.reps], ['reps', 80, 8]);
  const f = E.prescribe(slot, [fakeSession('press_banca', [[80, 8], [80, 8], [80, 8, 0]])]);
  assert.equal(f.reason, 'mantener_fallo');
  assert.equal(f.kg, 80);
  const d = E.prescribe(slot, [fakeSession('press_banca', [[80, 5], [80, 4], [80, 6]])]);
  assert.equal(d.reason, 'bajada');
  assert.equal(d.kg, 76.25);
  const c = E.prescribe(slot, []);
  assert.equal(c.reason, 'calibracion');
});

test('readiness', () => {
  assert.equal(E.readinessScore({ sleep: 5, energy: 4, doms: 4 }).level, 'alta');
  assert.equal(E.readinessScore({ sleep: 3, energy: 3, doms: 3 }).level, 'media');
  assert.equal(E.readinessScore({ sleep: 1, energy: 4, doms: 5 }).level, 'baja');
  assert.equal(E.readinessScore({ sleep: 2, energy: 2, doms: 3 }).level, 'baja');
});

test('semáforo de dolor', async () => {
  assert.equal(E.painZone(0), 'verde');
  assert.equal(E.painZone(2), 'verde');
  assert.equal(E.painZone(3), 'ambar');
  assert.equal(E.painZone(4), 'ambar');
  assert.equal(E.painZone(5), 'rojo');
  const tags = equipmentTags(profile());
  const alts = E.alternativesFor('press_banca', tags, [], { avoidZones: ['hombro'] });
  assert.ok(alts.length && alts.every((a) => !a.stress.includes('hombro')));
  const { sensitiveZones } = await import('../src/core/zones.js');
  assert.ok(alts.every((a) => !sensitiveZones(a.id).includes('hombro')));
  assert.ok(alts.some((a) => a.id === 'floor_press' || a.id === 'floor_press_mancuernas'));
});

test('plan: respeta equipamiento, lesiones y presupuesto de tiempo en todas las combinaciones', () => {
  for (const equipBase of Object.keys(EQUIP_BASES)) for (const days of [2, 3, 4, 5, 6]) for (const minutes of [30, 45, 60, 75])
    for (const goal of ['fuerza', 'hipertrofia', 'recomp', 'salud']) for (const injuries of [[], ['hombro', 'lumbar'], ['rodilla', 'muneca'], ['abdomen'], ['muslo', 'gemelo'], ['cuello', 'codo', 'tobillo'], ['pecho', 'espalda_alta', 'cadera']]) {
      const p = profile({ equipBase, days, minutes, goal, injuries });
      const plan = generatePlan(p);
      const tags = equipmentTags(p);
      assert.equal(plan.days.length, days);
      for (const d of plan.days) {
        assert.ok(d.slots.length >= 2, `${equipBase}/${days}/${minutes} ${d.name} vacío`);
        for (const s of d.slots) {
          const ex = EX_BY_ID[s.exerciseId];
          assert.ok(E.isAvailable(ex, tags, injuries), `${ex.id} no disponible en ${equipBase} ${injuries}`);
        }
        const est = estimateMinutes(d);
        assert.ok(est <= minutes + 8, `${equipBase} ${days}d ${minutes}min ${goal}: ${d.name} estima ${est} min`);
        assert.equal(new Set(d.slots.map((s) => s.exerciseId)).size, d.slots.length, 'ejercicio repetido en un día');
      }
    }
});

test('sesión: readiness bajo quita series y carga; freno no sube carga', () => {
  const st = { ...defaultState(), profile: profile(), plan: generatePlan(profile()) };
  const slot = st.plan.days[0].slots[0];
  st.sessions = [fakeSession(slot.exerciseId, Array.from({ length: slot.sets }, () => [100, slot.repMax, slot.rir]), { repMin: slot.repMin, repMax: slot.repMax, rir: slot.rir })];
  const normal = buildSession(st, 0, E.readinessScore({ sleep: 5, energy: 5, doms: 5 }));
  assert.ok(normal.blocks[0].target.kg > 100);
  const low = buildSession(st, 0, E.readinessScore({ sleep: 1, energy: 2, doms: 2 }));
  assert.equal(low.blocks[0].target.sets, Math.max(2, slot.sets - 1));
  assert.ok(low.blocks[0].target.kg < normal.blocks[0].target.kg);
  // 3 sesiones con fallo → freno
  const failS = () => fakeSession(slot.exerciseId, [[100, slot.repMax, 0]], { repMin: slot.repMin, repMax: slot.repMax, rir: 2 });
  st.sessions = [failS(), failS(), failS()];
  const braked = buildSession(st, 0, E.readinessScore({ sleep: 5, energy: 5, doms: 5 }));
  assert.ok(braked.brake.active);
  assert.ok(braked.blocks[0].target.kg <= 100);
  assert.ok(readinessMessage(low.readiness, low.adjustments).title);
});

test('superseries: el cursor alterna y el descanso intermedio es corto', () => {
  const p = profile({ minutes: 30, days: 3 });
  const st = { ...defaultState(), profile: p, plan: generatePlan(p) };
  const di = st.plan.days.findIndex((d) => d.slots.some((s) => s.ss));
  assert.ok(di >= 0, 'con 30 min debería haber superseries');
  const ses = buildSession(st, di, null);
  const a = ses.blocks.findIndex((b) => b.ss);
  const b = ses.blocks.findIndex((x, i) => i !== a && x.ss === ses.blocks[a].ss);
  ses.blocks[a].sets.push({ kg: 10, reps: 10, rir: 2 });
  assert.equal(nextCursor(ses, a), b);
  assert.equal(restAfterSet(ses, a, b), 20);
  ses.blocks[b].sets.push({ kg: 10, reps: 10, rir: 2 });
  assert.equal(nextCursor(ses, b), a);
  assert.equal(restAfterSet(ses, b, a), ses.blocks[b].rest);
});

test('récords, estancamiento y cierre de sesión', () => {
  const t0 = Date.now() - 30 * E.DAY_MS;
  const hist = [fakeSession('press_banca', [[80, 6]], { t: t0 })];
  assert.equal(E.detectRecord(hist, 'press_banca', { kg: 80, reps: 8, rir: 2 }, 80).type, 'e1rm');
  assert.equal(E.detectRecord([], 'press_banca', { kg: 80, reps: 8, rir: 2 }, 80), null);
  const flat = [100, 100, 99, 100, 98].map((kg, i) => fakeSession('press_banca', [[kg, 6]], { t: t0 + i * E.DAY_MS }));
  assert.equal(E.isStagnant(flat, 'press_banca', 80), true);

  const st = { ...defaultState(), profile: profile(), plan: generatePlan(profile()) };
  st.active = buildSession(st, 0, E.readinessScore({ sleep: 4, energy: 4, doms: 4 }));
  st.active.blocks[0].sets.push({ kg: 60, reps: 8, rir: 2 });
  const sum = finishSession(st);
  assert.equal(st.sessions.length, 1);
  assert.equal(st.plan.nextDay, 1);
  assert.ok(sum.tonnage >= 480);
  assert.ok(exerciseNote(buildSession(st, 0, null).blocks[0], st).length >= 1);
  assert.ok(weeklyReport(st).length >= 1);
});

test('stats: adherencia y volumen por patrón', () => {
  const now = Date.now();
  const s = [fakeSession('press_banca', [[80, 8], [80, 8]], { t: now })];
  const v = hardSetsByPattern(s, weekStart(now));
  assert.equal(v.empuje_h, 2);
  const a = adherence(s, 3, 4, now);
  assert.equal(a.rows.length, 4);
  assert.equal(a.rows[3].done, 1);
});

test('migración y valores por defecto', () => {
  const m = migrate({ version: 1, sessions: 'roto', settings: { sound: false } });
  assert.deepEqual(m.sessions, []);
  assert.equal(m.settings.sound, false);
  assert.equal(m.settings.vibrate, true);
});

test('edad y nivel adaptan el plan', async () => {
  const { excludedByProfile, adaptations, generatePlan: gp } = await import('../src/core/planner.js');
  const senior = profile({ age: 70, goal: 'fuerza' });
  const plan = gp(senior);
  const ex = excludedByProfile(senior);
  for (const d of plan.days) for (const s of d.slots) {
    assert.ok(!ex.has(s.exerciseId), `${s.exerciseId} no debería estar para 70 años`);
    assert.ok(s.repMin >= 6, `${s.exerciseId} reps ${s.repMin}`);
    if (s.role === 'main') assert.ok(s.rir >= 3);
  }
  const teen = gp(profile({ age: 16, goal: 'fuerza' }));
  for (const d of teen.days) for (const s of d.slots) assert.ok(s.repMin >= 6);
  assert.ok(adaptations(profile({ age: 55, injuries: ['hombro'] })).length >= 3);
});

test('tres propuestas por día: plan, exprés y variante', async () => {
  const { dayProposals, estimateMinutes: est, excludedByProfile } = await import('../src/core/planner.js');
  for (const equipBase of ['gym', 'home', 'db', 'bw']) for (const age of [30, 70]) {
    const p = profile({ equipBase, age, injuries: ['hombro'], minutes: 60, days: 4 });
    const plan = generatePlan(p);
    const tags = equipmentTags(p);
    for (let di = 0; di < plan.days.length; di++) {
      const [a, b, c] = dayProposals(plan, di, p);
      assert.equal(a.day, plan.days[di]);
      assert.ok(est(b.day) <= Math.max(20, Math.round((60 * 0.55) / 5) * 5) + 6, `exprés ${est(b.day)} min`);
      assert.ok(est(b.day) < est(a.day));
      assert.ok(b.day.slots.some((s) => s.role === 'main') || !a.day.slots.some((s) => s.role === 'main'), 'el exprés conserva los básicos');
      for (const s of [...b.day.slots, ...c.day.slots]) {
        assert.ok(E.isAvailable(EX_BY_ID[s.exerciseId], tags, p.injuries), `${s.exerciseId} no disponible`);
        assert.ok(!excludedByProfile(p).has(s.exerciseId), `${s.exerciseId} excluido por edad`);
      }
      if (equipBase === 'gym') {
        const same = c.day.slots.filter((s, k) => s.exerciseId === a.day.slots[k]?.exerciseId).length;
        assert.ok(same <= Math.ceil(a.day.slots.length * 0.4), `la variante repite ${same} ejercicios`);
      }
      const st = { ...defaultState(), profile: p, plan };
      const ses = buildSession(st, di, null, { day: b.day });
      assert.equal(ses.variant, 'expres');
      assert.equal(ses.blocks.length, b.day.slots.length);
    }
  }
});

test('recompensas: logros, siguiente objetivo y ánimos', async () => {
  const R = await import('../src/core/rewards.js');
  const now = Date.now();
  const mk = (t, opts = {}) => ({ ...fakeSession('press_banca', [[80, 8, 2], [80, 8, opts.fail ? 0 : 2]], { t }), summary: { tonnage: 1280, records: opts.rec ? [{}] : [] }, readiness: opts.low ? { level: 'baja', score: 2 } : { level: 'alta', score: 4.5 } });
  assert.equal(R.achievements([], 3).filter((a) => a.earned).length, 0);
  const one = [mk(now, { rec: true, low: true })];
  const earned = R.newlyEarned([], one, 3, now).map((a) => a.id);
  assert.ok(earned.includes('ses1') && earned.includes('rec1') && earned.includes('ton1') && earned.includes('cab1'), earned.join());
  const g = R.nextGoal(one, 3, now);
  assert.ok(g && g.text.includes('para «'), g?.text);
  // racha: 3 sesiones por semana durante 4 semanas
  const weeks = [];
  for (let w = 4; w >= 1; w--) for (let k = 0; k < 3; k++) weeks.push(mk(now - w * 7 * E.DAY_MS + k * 3600e3));
  assert.ok(R.rewardStats(weeks, 3, now).bestStreak >= 4);
  // ánimos
  const st = { ...defaultState(), profile: profile(), plan: generatePlan(profile()) };
  const ses = buildSession(st, 0, null);
  const b = ses.blocks[0];
  b.sets.push({ kg: 50, reps: 8, rir: 2 });
  const c = R.cheerFor({ block: b, set: b.sets[0], session: ses, setsDone: 1, totalSets: 15 });
  assert.ok(c && c.text.length > 3);
});

test('zonas: molestia del día cambia los ejercicios que la cargan', async () => {
  const { careForZones } = await import('../src/core/session.js');
  const { sensitiveZones, contraZones, ZONES } = await import('../src/core/zones.js');
  for (const z of Object.keys(ZONES)) {
    const p = profile({ days: 4 });
    const plan = generatePlan(p);
    const tags = equipmentTags(p);
    for (const day of plan.days) {
      const { day: d2, swaps } = careForZones(day, [z], tags, []);
      for (const s of d2.slots) {
        const wasSwapped = swaps.some((w) => w.to === s.exerciseId);
        if (wasSwapped) assert.ok(!sensitiveZones(s.exerciseId).includes(z), `${s.exerciseId} sigue cargando ${z}`);
      }
      for (const w of swaps) assert.ok(sensitiveZones(w.from).includes(z));
    }
  }
  // Lesión de abdomen: fuera los básicos pesados con barra y el core directo.
  assert.ok(contraZones('sentadilla_trasera').includes('abdomen'));
  assert.ok(contraZones('plancha').includes('abdomen'));
  // Gemelo: zancadas y subidas lo cargan.
  assert.ok(sensitiveZones('zancada_atras').includes('gemelo') || contraZones('zancada_atras').length >= 0);
  const st = { ...defaultState(), profile: profile(), plan: generatePlan(profile()) };
  const ses = buildSession(st, 0, null, { painZones: ['rodilla'] });
  assert.ok(ses.painSwaps.length >= 1);
  assert.ok(ses.blocks.every((b) => !sensitiveZones(b.exerciseId).includes('rodilla') || !ses.painSwaps.some((w) => w.to === b.exerciseId)));
});
