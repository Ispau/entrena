// Build: empaqueta los módulos ES en un único index.html autocontenido (funciona
// con doble clic, sin servidor) y copia los recursos de la PWA a dist/.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, cpSync } from 'node:fs';
import { createHash } from 'node:crypto';

const out = 'dist';
mkdirSync(out, { recursive: true });
const js = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: ['es2020', 'safari14'], write: false, legalComments: 'none' });
const css = await build({ entryPoints: ['src/styles.css'], bundle: true, minify: true, write: false, loader: { '.css': 'css', '.woff2': 'dataurl' } });
const code = js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync('src/index.html', 'utf8')
  .replace('/*CSS*/', () => css.outputFiles[0].text)
  .replace('/*JS*/', () => code);
writeFileSync(`${out}/index.html`, html);
const version = createHash('sha256').update(html).digest('hex').slice(0, 10);
cpSync('public', out, { recursive: true });
writeFileSync(`${out}/sw.js`, readFileSync('public/sw.js', 'utf8').replace('__VERSION__', version));
// Motor de visión (WebAssembly de MediaPipe, Apache-2.0): se carga solo al usar la cámara.
cpSync('node_modules/@mediapipe/tasks-vision/wasm', `${out}/mediapipe`, { recursive: true });
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KB · versión ${version}`);
