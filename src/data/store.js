// Persistencia offline: IndexedDB con almacenes indexados y respaldo en localStorage.
//
// Base de datos "entrena" (v1):
//   kv        { key, value }                       perfil, plan, ajustes, sesión activa, registro de dolor
//   sessions  { id, startedAt, ... }               índice: startedAt
//   sets      { key, sessionId, exerciseId, at, kg, reps, rir, warmup, e1rm }
//             índices: exerciseId, at, ex_at [exerciseId, at]
//
// Si IndexedDB no está disponible (modo privado, algunos visores), todo el
// estado se guarda como JSON en localStorage; si tampoco, queda en memoria.

import { migrate, defaultState } from '../core/schema.js';
import { setE1rm } from '../core/engine.js';
import { EX_BY_ID } from '../core/exercises.js';

const DB_NAME = 'entrena';
const DB_VERSION = 1;
const LS_KEY = 'entrena.state.v1';
const KV_KEYS = ['version', 'profile', 'plan', 'active', 'painLog', 'settings'];

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const done = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('sin IndexedDB'));
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('sessions')) {
        db.createObjectStore('sessions', { keyPath: 'id' }).createIndex('startedAt', 'startedAt');
      }
      if (!db.objectStoreNames.contains('sets')) {
        const s = db.createObjectStore('sets', { keyPath: 'key' });
        s.createIndex('exerciseId', 'exerciseId');
        s.createIndex('at', 'at');
        s.createIndex('ex_at', ['exerciseId', 'at']);
      }
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('IndexedDB bloqueada'));
  });
}

// Filas planas de series: alimentan el índice por ejercicio y fecha.
function setRows(session) {
  const rows = [];
  for (const b of session.blocks ?? []) {
    const ex = EX_BY_ID[b.exerciseId];
    b.sets.forEach((s, i) => rows.push({
      key: `${session.id}:${b.uid}:${i}`, sessionId: session.id, exerciseId: b.exerciseId, pattern: b.pattern,
      at: s.at ?? session.startedAt, kg: s.kg, reps: s.reps, rir: s.rir, warmup: !!s.warmup,
      e1rm: ex ? setE1rm(ex, s, session.bodyweight) : null,
    }));
  }
  return rows;
}

class IdbStore {
  constructor(db) { this.db = db; this.kind = 'indexeddb'; }

  async load() {
    const tx = this.db.transaction(['kv', 'sessions'], 'readonly');
    const kv = await req(tx.objectStore('kv').getAll());
    const sessions = await req(tx.objectStore('sessions').index('startedAt').getAll());
    if (!kv.length && !sessions.length) {
      // Primera apertura: ¿hay datos antiguos en localStorage? Se migran.
      const legacy = readLocal();
      if (legacy) { await this.replaceAll(legacy); return legacy; }
      return defaultState();
    }
    const raw = Object.fromEntries(kv.map((r) => [r.key, r.value]));
    raw.sessions = sessions;
    return migrate(raw);
  }

  async put(key, value) {
    const tx = this.db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put({ key, value: clone(value) });
    return done(tx);
  }

  async putSession(session) {
    const tx = this.db.transaction(['sessions', 'sets'], 'readwrite');
    tx.objectStore('sessions').put(clone(session));
    const sets = tx.objectStore('sets');
    for (const row of setRows(session)) sets.put(row);
    return done(tx);
  }

  async deleteSession(id) {
    const tx = this.db.transaction(['sessions', 'sets'], 'readwrite');
    tx.objectStore('sessions').delete(id);
    const sets = tx.objectStore('sets');
    const all = await req(sets.getAll());
    for (const r of all) if (r.sessionId === id) sets.delete(r.key);
    return done(tx);
  }

  // Historial de un ejercicio vía índice compuesto [exerciseId, at].
  async setsForExercise(exerciseId, limit = 30) {
    const tx = this.db.transaction('sets', 'readonly');
    const idx = tx.objectStore('sets').index('ex_at');
    const range = IDBKeyRange.bound([exerciseId, 0], [exerciseId, Number.MAX_SAFE_INTEGER]);
    const out = [];
    await new Promise((res, rej) => {
      const c = idx.openCursor(range, 'prev');
      c.onsuccess = () => {
        const cur = c.result;
        if (!cur || out.length >= limit) return res();
        out.push(cur.value);
        cur.continue();
      };
      c.onerror = () => rej(c.error);
    });
    return out;
  }

  async replaceAll(state) {
    const tx = this.db.transaction(['kv', 'sessions', 'sets'], 'readwrite');
    for (const n of ['kv', 'sessions', 'sets']) tx.objectStore(n).clear();
    for (const k of KV_KEYS) tx.objectStore('kv').put({ key: k, value: clone(state[k]) });
    for (const s of state.sessions) {
      tx.objectStore('sessions').put(clone(s));
      for (const row of setRows(s)) tx.objectStore('sets').put(row);
    }
    return done(tx);
  }

  async clear() {
    const tx = this.db.transaction(['kv', 'sessions', 'sets'], 'readwrite');
    for (const n of ['kv', 'sessions', 'sets']) tx.objectStore(n).clear();
    await done(tx);
    try { localStorage.removeItem(LS_KEY); } catch { /* sin acceso */ }
  }
}

function readLocal() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? migrate(JSON.parse(raw)) : null;
  } catch { return null; }
}

// Respaldo: el estado completo como un único JSON.
class LocalStore {
  constructor() { this.kind = 'localstorage'; this.mem = null; }
  async load() { const s = readLocal() ?? defaultState(); this.mem = s; return s; }
  bind(state) { this.mem = state; }
  write() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(this.mem)); }
    catch { this.kind = 'memoria'; }
  }
  async put(key, value) { if (this.mem) this.mem[key] = value; this.write(); }
  async putSession() { this.write(); }
  async deleteSession() { this.write(); }
  async setsForExercise(exerciseId, limit = 30) {
    const out = [];
    for (const s of [...(this.mem?.sessions ?? [])].reverse()) for (const r of setRows(s).reverse()) {
      if (r.exerciseId === exerciseId) out.push(r);
      if (out.length >= limit) return out;
    }
    return out;
  }
  async replaceAll(state) { this.mem = state; this.write(); }
  async clear() { try { localStorage.removeItem(LS_KEY); } catch { /* */ } }
}

const clone = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

// Algunos visores incrustados dejan IndexedDB sin responder: nunca esperamos más de 2,5 s.
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('tiempo agotado')), ms))]);

export async function openStore() {
  try {
    const db = await withTimeout(openDb(), 2500);
    const store = new IdbStore(db);
    store.load = ((load) => () => withTimeout(load.call(store), 4000))(store.load);
    navigator.storage?.persist?.().catch?.(() => {});
    return store;
  } catch {
    return new LocalStore();
  }
}

export async function loadWithFallback(store) {
  try { return { store, state: await store.load() }; }
  catch {
    const ls = new LocalStore();
    return { store: ls, state: await ls.load() };
  }
}

export function exportBackup(state) {
  return JSON.stringify({ app: 'entrena', exportedAt: new Date().toISOString(), schema: state.version, state }, null, 2);
}
