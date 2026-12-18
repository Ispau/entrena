// Corrección de técnica con la cámara. MediaPipe Pose Landmarker (Apache-2.0)
// se ejecuta en el propio móvil (WebAssembly + GPU si hay). El vídeo nunca
// sale del dispositivo; ni se graba ni se envía.

import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { esc, openSheet, closeSheet } from './dom.js';
import { EX_BY_ID } from '../core/exercises.js';
import { MEDIA } from '../core/media.js';
import { createAnalyzer, formKindFor, FORM_INFO } from '../core/formcheck.js';

const WASM_PATH = './mediapipe';
const MODEL_PATH = './models/pose_landmarker_lite.task';

export const formKindForExercise = (id) => formKindFor(MEDIA[id]?.anim);

export function cameraAvailable() {
  // Dentro de un visor incrustado (iframe) el navegador bloquea la cámara.
  let framed = false;
  try { framed = window.self !== window.top; } catch { framed = true; }
  return typeof window !== 'undefined' && window.isSecureContext && !framed && !!navigator.mediaDevices?.getUserMedia;
}

let landmarkerPromise = null;
function getLandmarker() {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath: MODEL_PATH, delegate },
        runningMode: 'VIDEO', numPoses: 1,
        minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
      });
      try { return await PoseLandmarker.createFromOptions(fileset, opts('GPU')); }
      catch { return PoseLandmarker.createFromOptions(fileset, opts('CPU')); }
    })();
    landmarkerPromise.catch(() => { landmarkerPromise = null; });
  }
  return landmarkerPromise;
}

// Conexiones del esqueleto (lado izquierdo y derecho).
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 31], [24, 26], [26, 28], [28, 32]];

export function openFormCheck(app, exerciseId, { onUseReps } = {}) {
  const ex = EX_BY_ID[exerciseId];
  const kind = formKindForExercise(exerciseId);
  if (!kind) return;
  const info = FORM_INFO[kind];
  let facing = 'user';
  let stream = null, raf = 0, alive = true, analyzer = createAnalyzer(kind), lastVideoTime = -1, reps = 0;

  if (!cameraAvailable()) {
    openSheet(`<h2>Cámara no disponible aquí</h2>
      <p>La cámara del navegador solo funciona cuando la app se abre desde una dirección segura (https), por ejemplo instalada desde GitHub Pages o Netlify. Abierta como archivo o dentro de una vista previa, el navegador la bloquea.</p>
      <button class="btn primary wide" data-act="sheet-close">Entendido</button>`);
    return;
  }

  openSheet(`
    <div class="row between"><h2 style="margin:0">${esc(ex.name)}</h2><button class="btn sm ghost" data-act="sheet-close">Cerrar</button></div>
    <p class="small muted" style="margin:6px 0 10px">${esc(info.setup)}</p>
    <div class="cam" id="cam">
      <video id="cam-video" playsinline muted autoplay></video>
      <canvas id="cam-canvas"></canvas>
      <div class="cam-hud"><b class="num" id="cam-reps">0</b><span>reps</span></div>
      <div class="cam-status" id="cam-status">Preparando la cámara…</div>
      <div class="cam-cue" id="cam-cue" hidden></div>
    </div>
    <div class="grid2" style="margin-top:10px">
      <button class="btn ghost" id="cam-flip">Cambiar cámara</button>
      <button class="btn ghost" id="cam-reset">Reiniciar</button>
    </div>
    <button class="btn primary big" style="margin-top:10px" id="cam-use" disabled>Usar 0 repeticiones</button>
    <p class="small muted" style="margin:10px 0 0">${esc(info.measures)} El vídeo se analiza en tu móvil: no se graba ni se envía a ningún sitio.</p>`, {
    onMount(root) {
      const video = root.querySelector('#cam-video');
      const canvas = root.querySelector('#cam-canvas');
      const ctx = canvas.getContext('2d');
      const $reps = root.querySelector('#cam-reps');
      const $status = root.querySelector('#cam-status');
      const $cue = root.querySelector('#cam-cue');
      const $use = root.querySelector('#cam-use');
      let cueTimer = 0;

      const setStatus = (t) => { $status.textContent = t; $status.hidden = !t; };
      const showCue = (t, good) => {
        $cue.textContent = t; $cue.hidden = false; $cue.className = `cam-cue ${good ? 'good' : ''}`;
        clearTimeout(cueTimer); cueTimer = setTimeout(() => { $cue.hidden = true; }, 3500);
      };
      const setReps = (n) => {
        reps = n; $reps.textContent = n;
        $use.disabled = n === 0;
        $use.textContent = `Usar ${n} ${n === 1 ? 'repetición' : 'repeticiones'}`;
      };

      async function startCamera() {
        stopCamera();
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
        } catch (e) {
          setStatus(e?.name === 'NotAllowedError' ? 'Permiso de cámara denegado. Actívalo en los ajustes del navegador.' : 'No se pudo abrir la cámara.');
          return false;
        }
        if (!alive) { stopCamera(); return false; }
        video.srcObject = stream;
        video.classList.toggle('mirror', facing === 'user');
        canvas.classList.toggle('mirror', facing === 'user');
        await video.play().catch(() => {});
        return true;
      }
      function stopCamera() { stream?.getTracks().forEach((t) => t.stop()); stream = null; }

      function draw(lms) {
        const w = video.videoWidth, h = video.videoHeight;
        if (canvas.width !== w) { canvas.width = w; canvas.height = h; }
        ctx.clearRect(0, 0, w, h);
        if (!lms) return;
        ctx.lineWidth = Math.max(3, w / 160);
        ctx.lineCap = 'round';
        for (const [a, b] of BONES) {
          const p = lms[a], q = lms[b];
          if ((p.visibility ?? 1) < 0.5 || (q.visibility ?? 1) < 0.5) continue;
          ctx.strokeStyle = 'rgba(242,184,75,.9)';
          ctx.beginPath(); ctx.moveTo(p.x * w, p.y * h); ctx.lineTo(q.x * w, q.y * h); ctx.stroke();
        }
        ctx.fillStyle = '#ECEAE4';
        for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
          const p = lms[i];
          if ((p.visibility ?? 1) < 0.5) continue;
          ctx.beginPath(); ctx.arc(p.x * w, p.y * h, ctx.lineWidth * 1.2, 0, Math.PI * 2); ctx.fill();
        }
      }

      function loop(lm) {
        if (!alive) return;
        raf = requestAnimationFrame(() => loop(lm));
        if (video.readyState < 2 || video.currentTime === lastVideoTime) return;
        lastVideoTime = video.currentTime;
        const now = performance.now();
        let res;
        try { res = lm.detectForVideo(video, now); } catch { return; }
        const lms = res?.landmarks?.[0] ?? null;
        draw(lms);
        const out = analyzer.update(lms, now);
        if (Array.isArray(window.__ENTRENA_DEBUG)) window.__ENTRENA_DEBUG.push({ t: Math.round(now), m: out.metric, ph: out.phase, r: out.reps, st: out.status, vt: video.currentTime });
        if (out.status === 'sin_persona') setStatus('No te veo: aléjate un poco de la cámara.');
        else if (out.status === 'poco_visible') setStatus('Ponte de lado y que se vea todo el cuerpo.');
        else setStatus('');
        if (out.reps !== reps) {
          setReps(out.reps);
          app.vibrate(40);
        }
        for (const c of out.cues) {
          const good = c.startsWith('¡');
          showCue(c, good);
        }
      }

      (async () => {
        setStatus('Cargando el modelo de visión (solo la primera vez, unos 6 MB)…');
        let lm;
        try { lm = await getLandmarker(); }
        catch { setStatus('No se pudo cargar el modelo de visión. Comprueba la conexión la primera vez.'); return; }
        if (!alive) return;
        setStatus('Abriendo la cámara…');
        if (!(await startCamera())) return;
        setStatus('Colócate de lado y empieza cuando quieras.');
        loop(lm);
      })();

      root.querySelector('#cam-flip').addEventListener('click', async () => {
        facing = facing === 'user' ? 'environment' : 'user';
        await startCamera();
      });
      root.querySelector('#cam-reset').addEventListener('click', () => { analyzer = createAnalyzer(kind); setReps(0); $cue.hidden = true; });
      $use.addEventListener('click', () => { const n = reps; closeSheet(); onUseReps?.(n); });

      return () => { alive = false; cancelAnimationFrame(raf); clearTimeout(cueTimer); stopCamera(); };
    },
  });
}
