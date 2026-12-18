// Entrenador 3D: maniquí anatómico con three.js.
// Reutiliza el mismo solver con restricciones articulares que la vista 2D
// (anim.js) y lo proyecta a 3D: plano sagital (x, y) + profundidad lateral (z).
// Cada segmento es un tubo de sección elíptica con el perfil anatómico real
// (más ancho delante o detrás según el músculo) y los músculos que trabajan se
// pintan sobre su superficie como color de vértice.

import {
  WebGLRenderer, Scene, PerspectiveCamera, HemisphereLight, DirectionalLight, Mesh, Group,
  BufferGeometry, BufferAttribute, MeshStandardMaterial, MeshBasicMaterial, SphereGeometry, CylinderGeometry,
  BoxGeometry, TorusGeometry, CircleGeometry, Vector3, Matrix4, Color, Line, LineBasicMaterial, SRGBColorSpace,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EX_BY_ID } from '../core/exercises.js';
import { mediaFor } from '../core/media.js';
import { ARCHETYPES, solve, poseAt, G, L, PROFILE, ON_BODY, interp } from './anim.js';

const S = 0.01;              // 1 px del modelo 2D = 1 cm
const HIP_Z = 0.085;         // media anchura de cadera
const SH_Z = 0.165;          // media anchura de hombros
const to3 = (p, z = 0) => new Vector3((p[0] - 120) * S, (G - p[1]) * S, z);

const COLORS = {
  skin: new Color('#d6cfc0'),
  skinFar: new Color('#b9b1a2'),
  p: new Color('#ff6a45'),
  s: new Color('#c0644d'),
};

// Anchura lateral (media, px) por segmento y altura relativa.
const LATERAL = {
  torso: { t: [0, 0.2, 0.45, 0.78, 0.92, 1], w: [14.5, 14, 12, 16, 17, 12] },
};

// ── Geometría anatómica ─────────────────────────────────────────────
// Tubo a lo largo de +Y (longitud real del hueso), frente = +X, lateral = Z.
function segmentGeometry(seg, muscles, far) {
  const pr = PROFILE[seg];
  const len = (seg === 'torso' ? L.torso : seg === 'foot' ? L.foot : L[seg]) * S;
  const RINGS = 22, RAD = 20;
  const pos = [], col = [], idx = [];
  const skin = far ? COLORS.skinFar : COLORS.skin;
  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS;
    const f = interp(pr.t, pr.f, t) * S;
    const b = interp(pr.t, pr.b, t) * S;
    const w = LATERAL[seg] ? interp(LATERAL[seg].t, LATERAL[seg].w, t) * S : ((f + b) / 2) * 0.92;
    for (let j = 0; j <= RAD; j++) {
      const a = (j / RAD) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      const x = c >= 0 ? f * c : b * c;
      pos.push(x, t * len, w * s);
      let color = skin;
      for (const [m, tone] of muscles) {
        const spec = ON_BODY[m];
        if (!spec || spec[0] !== seg) continue;
        const [, side, t0, t1] = spec;
        const sideOk = side === 0 || (side === 1 ? c > 0.2 : c < -0.2);
        if (sideOk && t >= t0 && t <= t1) { color = tone === 'p' ? COLORS.p : COLORS.s; if (tone === 'p') break; }
      }
      col.push(color.r, color.g, color.b);
    }
  }
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < RAD; j++) {
    const a = i * (RAD + 1) + j, b2 = a + RAD + 1;
    idx.push(a, b2, a + 1, b2, b2 + 1, a + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const bodyMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.02 });
const skinMat = (far) => new MeshStandardMaterial({ color: far ? COLORS.skinFar : COLORS.skin, roughness: 0.62 });
const ironMat = new MeshStandardMaterial({ color: '#2a2f38', roughness: 0.45, metalness: 0.55 });
const steelMat = new MeshStandardMaterial({ color: '#b9c0cb', roughness: 0.3, metalness: 0.85 });
const accentMat = new MeshStandardMaterial({ color: '#5b93ff', roughness: 0.5, metalness: 0.25 });
const propMat = new MeshStandardMaterial({ color: '#3a414d', roughness: 0.85 });

// Orienta un objeto cuyo eje local Y va de P a Q, con el frente (X) en `front`.
const _m = new Matrix4(), _x = new Vector3(), _y = new Vector3(), _z = new Vector3();
function place(obj, P, Q, front) {
  _y.subVectors(Q, P).normalize();
  _x.copy(front).addScaledVector(_y, -front.dot(_y)).normalize();
  _z.crossVectors(_x, _y);
  _m.makeBasis(_x, _y, _z);
  obj.quaternion.setFromRotationMatrix(_m);
  obj.position.copy(P);
}

// Frente anatómico en el plano sagital (igual que la vista 2D).
function front2(seg, P, Q) {
  const dx = Q.x - P.x, dy = Q.y - P.y;
  const d = Math.hypot(dx, dy) || 1;
  // En 3D el eje y va hacia arriba: se invierte respecto a la pantalla.
  return seg === 'torso' ? new Vector3(dy / d, -dx / d, 0) : new Vector3(-dy / d, dx / d, 0);
}

function buildBody(muscles) {
  const g = new Group();
  const mk = (seg, far) => { const m = new Mesh(segmentGeometry(seg, muscles, far), bodyMat); g.add(m); return m; };
  const sphere = (r, far, mat) => { const m = new Mesh(new SphereGeometry(r, 18, 14), mat ?? skinMat(far)); g.add(m); return m; };
  const deltTone = muscles.find(([m, t]) => m.startsWith('deltoide') && t === 'p') ? 'p' : muscles.some(([m]) => m.startsWith('deltoide')) ? 's' : null;
  const deltMat = deltTone ? new MeshStandardMaterial({ color: COLORS[deltTone], roughness: 0.6 }) : null;
  const parts = { torso: mk('torso', false) };
  for (const side of ['n', 'f']) {
    const far = side === 'f';
    parts[side] = {
      thigh: mk('thigh', far), shin: mk('shin', far), foot: mk('foot', far), ua: mk('ua', far), fa: mk('fa', far),
      knee: sphere(0.047, far), ankle: sphere(0.03, far), elbow: sphere(0.036, far), hand: sphere(0.034, far),
      hipJ: sphere(0.075, far), shoulder: sphere(0.062, far, deltMat ?? skinMat(far)),
    };
  }
  parts.neck = new Mesh(new CylinderGeometry(0.045, 0.05, 0.1, 14), skinMat(false)); g.add(parts.neck);
  parts.head = sphere(0.1, false);
  parts.head.scale.set(0.9, 1.1, 0.85);
  return { group: g, parts };
}

// ── Cargas y soportes ───────────────────────────────────────────────
function barbell() {
  const g = new Group();
  const bar = new Mesh(new CylinderGeometry(0.014, 0.014, 1.75, 12), steelMat);
  bar.rotation.x = Math.PI / 2; g.add(bar);
  for (const z of [-0.6, 0.6]) {
    const plate = new Mesh(new CylinderGeometry(0.15, 0.15, 0.05, 32), ironMat);
    plate.rotation.x = Math.PI / 2; plate.position.z = z; g.add(plate);
    const ring = new Mesh(new TorusGeometry(0.12, 0.008, 6, 32), accentMat);
    ring.position.z = z + Math.sign(z) * 0.026; g.add(ring);
  }
  return g;
}
function dumbbell() {
  const g = new Group();
  const h = new Mesh(new CylinderGeometry(0.012, 0.012, 0.16, 10), steelMat); h.rotation.x = Math.PI / 2; g.add(h);
  for (const z of [-0.07, 0.07]) {
    const w = new Mesh(new CylinderGeometry(0.045, 0.045, 0.05, 18), accentMat); w.rotation.x = Math.PI / 2; w.position.z = z; g.add(w);
  }
  return g;
}
function kettlebell() {
  const g = new Group();
  const b = new Mesh(new SphereGeometry(0.075, 20, 16), accentMat); b.position.y = -0.09; g.add(b);
  const h = new Mesh(new TorusGeometry(0.04, 0.01, 8, 20, Math.PI), ironMat); h.rotation.y = Math.PI / 2; h.position.y = -0.02; g.add(h);
  return g;
}

function buildProps(scene, arch) {
  const floor = new Mesh(new CircleGeometry(5, 64), new MeshStandardMaterial({ color: '#151920', roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.002; scene.add(floor);
  const shadow = new Mesh(new CircleGeometry(0.6, 48), new MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.35 }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.001; scene.add(shadow);
  for (const p of arch.props ?? []) {
    if (p.type === 'rect') {
      const w = p.w * S, h = p.h * S;
      const box = new Mesh(new BoxGeometry(w, h, 0.34), propMat);
      box.position.set((p.x - 120) * S + w / 2, (G - p.y) * S - h / 2, 0); scene.add(box);
    }
    if (p.type === 'line') {
      const A = to3([p.x1, p.y1]), B = to3([p.x2, p.y2]);
      const len = A.distanceTo(B);
      const thick = Math.max(0.02, p.w * S * 0.9);
      const pad = new Mesh(new BoxGeometry(thick * 2, len, p.w >= 6 ? 0.34 : thick * 2), propMat);
      place(pad, A, B, new Vector3(0, 0, 0).add(new Vector3(-(B.y - A.y), B.x - A.x, 0).normalize()));
      pad.position.lerpVectors(A, B, 0.5); scene.add(pad);
    }
    if (p.type === 'bar') {
      const bar = new Mesh(new CylinderGeometry(0.016, 0.016, 1.3, 12), steelMat);
      bar.rotation.x = Math.PI / 2; bar.position.copy(to3([p.x, p.y])); scene.add(bar);
    }
  }
  return shadow;
}

// ── Montaje ─────────────────────────────────────────────────────────
export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

export function mountExercise3D(host, exerciseId, tags, { onPhase, view = 'tres', autoRotate = false, compact = false } = {}) {
  const ex = EX_BY_ID[exerciseId];
  const media = ex && mediaFor(ex, tags);
  const arch = media && ARCHETYPES[media.anim];
  if (!arch) return null;
  arch.key = media.anim;

  let renderer;
  try { renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' }); }
  catch { return null; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  host.innerHTML = '';
  host.appendChild(renderer.domElement);
  renderer.domElement.className = compact ? 'anim-3d compact' : 'anim-3d';
  renderer.domElement.setAttribute('aria-label', `Animación 3D: ${ex.name}. Arrastra para girar.`);

  const scene = new Scene();
  scene.add(new HemisphereLight('#f4efe6', '#1a1d24', 1.15));
  const key = new DirectionalLight('#ffffff', 1.6); key.position.set(2.5, 4, 3); scene.add(key);
  const rim = new DirectionalLight('#8fb4ff', 0.6); rim.position.set(-3, 2, -2.5); scene.add(rim);

  const muscles = [...media.p.map((m) => [m, 'p']), ...media.s.map((m) => [m, 's'])];
  const body = buildBody(muscles);
  scene.add(body.group);
  const shadow = buildProps(scene, arch);

  // Cargas
  const loads = [];
  const impl = media.impl;
  const at = arch.load;
  const isCable = at === 'cable' || impl === 'cable' || impl === 'band';
  if (!isCable && impl !== 'none' && impl !== 'machine' && at !== 'none') {
    if (impl === 'barbell' || at === 'back' || at === 'front' || at === 'hips' || at === 'landmine') loads.push({ kind: 'bar', obj: barbell() });
    else if (at === 'wheel') loads.push({ kind: 'wheel', obj: (() => { const w = new Mesh(new CylinderGeometry(0.08, 0.08, 0.06, 24), accentMat); w.rotation.x = Math.PI / 2; const g = new Group(); g.add(w); return g; })() });
    else {
      const make = impl === 'kettlebell' ? kettlebell : dumbbell;
      loads.push({ kind: 'hand', side: 'n', obj: make() });
      if (at === 'both_hands' || ['bench_press', 'incline_press', 'floor_press', 'ohp', 'row_supported', 'lateral_raise', 'lunge', 'split_squat', 'step_up', 'rdl', 'single_leg_rdl'].includes(arch.key) && impl !== 'kettlebell') loads.push({ kind: 'hand', side: 'f', obj: make() });
    }
  }
  if (at === 'wheel' && !loads.length) loads.push({ kind: 'wheel', obj: (() => { const w = new Mesh(new CylinderGeometry(0.08, 0.08, 0.06, 24), accentMat); w.rotation.x = Math.PI / 2; const g = new Group(); g.add(w); return g; })() });
  for (const l of loads) scene.add(l.obj);
  let cable = null;
  if (isCable && arch.anchor) {
    cable = new Line(new BufferGeometry().setFromPoints([new Vector3(), new Vector3()]), new LineBasicMaterial({ color: impl === 'band' ? '#f2b84b' : '#b9c0cb' }));
    scene.add(cable);
  }

  // Cámara: encuadra todo el recorrido (cabeza, manos y pies en varios fotogramas).
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const s = solve(poseAt(arch, i / 8));
    for (const p of [s.head, s.w1, s.w2, s.toe1, s.toe2, s.hip, s.k1]) pts.push(to3(p));
    pts.push(to3([s.head[0], s.head[1] - L.head]));
  }
  const min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const p of pts) { min.min(p); max.max(p); }
  min.y = Math.min(min.y, 0);
  const center = min.clone().add(max).multiplyScalar(0.5);
  const camera = new PerspectiveCamera(30, 4 / 3, 0.05, 50);
  const VIEWS0 = { lado: [0, 0.15], tres: [0.62, 0.22], frente: [Math.PI / 2, 0.12] };
  // Distancia para que el movimiento entero quepa con la proporción real del hueco.
  const tanH = Math.tan((30 * Math.PI) / 360);
  // Esfera que envuelve cuerpo y carga (la barra mide 1,75 m de lado a lado):
  // así cabe en cualquier ángulo de giro y en cualquier proporción de pantalla.
  const halfZ = loads.some((l) => l.kind === 'bar') ? 0.9 : SH_Z + 0.12;
  const corners = [];
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [-halfZ, halfZ]) corners.push(new Vector3(x, y, z).sub(center));
  // Distancia mínima para que todas las esquinas queden dentro del encuadre
  // desde la dirección actual de la cámara (con un margen del 8 %).
  const fitDist = (aspect, dirv) => {
    const fwd = dirv.clone().negate();
    const right = new Vector3().crossVectors(fwd, new Vector3(0, 1, 0)).normalize();
    const up = new Vector3().crossVectors(right, fwd);
    const tanW = tanH * aspect;
    let need = 0;
    for (const c of corners) {
      const depth = c.dot(fwd);
      need = Math.max(need, Math.abs(c.dot(right)) / tanW - depth, Math.abs(c.dot(up)) / tanH - depth);
    }
    return Math.max(1.6, need * 1.04);
  };
  const viewDir = (az, el) => new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  let dist = fitDist(4 / 3, viewDir(...(VIEWS0[view] ?? VIEWS0.tres)));
  const VIEWS = { lado: [0, 0.15], tres: [0.62, 0.22], frente: [Math.PI / 2, 0.12] };
  const setView = (name) => {
    const [az, el] = VIEWS[name] ?? VIEWS.tres;
    dist = fitDist(camera.aspect, viewDir(az, el));
    camera.position.set(center.x + Math.sin(az) * dist * Math.cos(el), center.y + Math.sin(el) * dist, center.z + Math.cos(az) * dist * Math.cos(el));
    camera.lookAt(center);
    controls?.update();
  };
  let controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(center);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.minDistance = dist * 0.55;
  controls.maxDistance = dist * 1.6;
  controls.minPolarAngle = 0.25;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;
  controls.autoRotate = autoRotate;
  controls.autoRotateSpeed = 0.9;
  controls.addEventListener('start', () => { controls.autoRotate = false; });
  setView(view);
  shadow.position.x = center.x;

  const resize = () => {
    const w = host.clientWidth || 320;
    // Si el hueco tiene altura propia se usa; si no, proporción por defecto.
    const h = host.clientHeight > 60 ? host.clientHeight : Math.round(w * (compact ? 0.62 : 0.75));
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = host.clientHeight > 60 ? '100%' : 'auto';
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const dirv = camera.position.clone().sub(center).normalize();
    const nd = fitDist(camera.aspect, dirv);
    if (Math.abs(nd - dist) > 0.01) {
      camera.position.copy(center).addScaledVector(dirv, nd);
      controls.minDistance = nd * 0.55; controls.maxDistance = nd * 1.6;
      dist = nd;
    }
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(host);

  // Actualiza el maniquí con una pose.
  const P = body.parts;
  const update = (pose) => {
    const s = solve(pose);
    const hipC = to3(s.hip), shC = to3(s.sh);
    place(P.torso, hipC, shC, front2('torso', hipC, shC));
    const headC = to3(s.head);
    const neckA = shC.clone().lerp(headC, 0.25), neckB = shC.clone().lerp(headC, 0.7);
    place(P.neck, neckA, neckB, front2('torso', neckA, neckB));
    P.neck.position.lerpVectors(neckA, neckB, 0.5);
    P.head.position.copy(headC);
    P.head.quaternion.copy(P.neck.quaternion);
    for (const [side, k, a, toe, e, w, zs] of [['n', s.k1, s.a1, s.toe1, s.e1, s.w1, 1], ['f', s.k2, s.a2, s.toe2, s.e2, s.w2, -1]]) {
      const q = P[side];
      const hip = to3(s.hip, HIP_Z * zs), kn = to3(k, HIP_Z * zs), an = to3(a, HIP_Z * zs * 0.95), tt = to3(toe, HIP_Z * zs * 0.95);
      place(q.thigh, hip, kn, front2('thigh', hip, kn));
      place(q.shin, kn, an, front2('shin', kn, an));
      place(q.foot, an, tt, front2('foot', an, tt));
      q.hipJ.position.copy(hip); q.knee.position.copy(kn); q.ankle.position.copy(an);
      const sh = to3(s.sh, SH_Z * zs), el = to3(e, SH_Z * zs * 1.02), wr = to3(w, SH_Z * zs);
      place(q.ua, sh, el, front2('ua', sh, el));
      place(q.fa, el, wr, front2('fa', el, wr));
      q.shoulder.position.copy(sh); q.elbow.position.copy(el); q.hand.position.copy(wr);
    }
    // Cargas
    for (const l of loads) {
      if (l.kind === 'bar') {
        const p = at === 'back' ? to3([s.sh[0] - 3, s.sh[1] - 5]) : at === 'front' ? to3([s.sh[0] + 9, s.sh[1] - 1]) : at === 'hips' ? to3([s.hip[0] + 2, s.hip[1] - 12]) : to3(s.w1);
        l.obj.position.copy(p);
      } else if (l.kind === 'wheel') {
        l.obj.position.copy(to3(s.w1));
      } else {
        const w = l.side === 'n' ? s.w1 : s.w2;
        l.obj.position.copy(to3(w, SH_Z * (l.side === 'n' ? 1 : -1)));
      }
    }
    if (cable) {
      const a = to3(arch.anchor);
      const h = to3(s.w1);
      cable.geometry.setFromPoints([a, h]);
    }
  };

  // Bucle de animación (mismo reloj y fases que la vista 2D).
  const [tAB, tBA] = arch.ms;
  const HOLD = arch.walk ? 0 : 350;
  const cycle = tAB + tBA + 2 * HOLD;
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const t0 = performance.now();
  let raf = 0, lastPhase = -1, visible = true, detached = 0;
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
  io.observe(host);
  const tick = (now) => {
    if (!renderer.domElement.isConnected) { if (++detached > 30) { dispose(); return; } raf = requestAnimationFrame(tick); return; }
    detached = 0;
    raf = requestAnimationFrame(tick);
    if (!visible) return;
    let k = 0.6, phase = 0;
    if (!reduce) {
      const t = (now - t0) % cycle;
      if (t < HOLD) { k = 0; phase = 0; }
      else if (t < HOLD + tAB) { k = (t - HOLD) / tAB; phase = 0; }
      else if (t < 2 * HOLD + tAB) { k = 1; phase = 1; }
      else { k = 1 - (t - 2 * HOLD - tAB) / tBA; phase = 1; }
    }
    update(poseAt(arch, k));
    controls.update();
    renderer.render(scene, camera);
    if (phase !== lastPhase) { lastPhase = phase; onPhase?.(reduce ? arch.phases?.join(' · ') : arch.phases?.[phase] ?? ''); }
  };
  raf = requestAnimationFrame(tick);

  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    ro.disconnect(); io.disconnect();
    controls.dispose();
    scene.traverse((o) => { o.geometry?.dispose?.(); });
    renderer.dispose();
  }
  if (typeof window !== 'undefined' && Array.isArray(window.__ENTRENA_DEBUG)) window.__ENTRENA_DEBUG.push({ cam: () => ({ dist: camera.position.distanceTo(center), aspect: camera.aspect, w: host.clientWidth, h: host.clientHeight, maxD: controls.maxDistance }) });
  return { stop: dispose, setView, alive: () => !disposed };
}
