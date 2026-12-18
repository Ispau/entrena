# Entrena

Entrenador de fuerza personal para el móvil. Funciona sin conexión, no necesita
cuentas y los datos no salen del dispositivo.

- **Plan a tu medida:** se adapta a tu edad, nivel, objetivo, días, minutos, material y lesiones.
- **Tres propuestas cada día:** según el plan, versión exprés o variante con otros ejercicios.
- **Progresión automática:** doble progresión por RIR, readiness diario, freno protector,
  detección de estancamiento y descargas.
- **Semáforo de dolor:** con molestias leves se sigue, si aumentan se ajusta o se cambia el
  ejercicio, y con dolor fuerte se bloquea.
- **Entrenador 3D:** maniquí anatómico que se gira con el dedo, con los músculos que trabajan iluminados.
- **Modo serie:** cuenta atrás 3-2-1, "¡Empieza!", animación de fondo y cronómetro que guarda el tiempo.
- **Corrección con cámara (en el móvil):** sentadilla, flexiones y peso muerto rumano.
- **Ánimos y logros** que premian la constancia, la fuerza y entrenar con cabeza.

## Publicar en GitHub Pages (gratis)

1. Crea un repositorio nuevo en GitHub, por ejemplo `entrena`. Puede ser público o privado
   con plan de pago.
2. Sube todos los archivos de esta carpeta, **sin** `node_modules` ni `dist`. Desde la web:
   *Add file → Upload files*, arrastra el contenido de la carpeta y pulsa *Commit changes*.
   La carpeta `.github` también hay que subirla: con la subida por la web, arrastra la
   carpeta entera. Con GitHub Desktop se sube sola.
3. En el repositorio: *Settings → Pages → Build and deployment → Source:* elige
   **GitHub Actions**.
4. Espera 1-2 minutos. En la pestaña *Actions* verás "Publicar en GitHub Pages" en verde.
   La app quedará en `https://TU-USUARIO.github.io/entrena/`.
5. En el móvil, abre esa dirección y elige "Añadir a pantalla de inicio". A partir de ahí
   funciona como una app, también sin conexión. La cámara ya funciona porque la dirección es https.

Cada vez que subas cambios, GitHub vuelve a pasar los tests y a publicar.

## Desarrollo

```
npm install
npm test          # 23 tests: motor, anatomía de las animaciones y cámara
npm run build     # genera dist/
npm start         # sirve dist/ en http://localhost:3000 (la cámara funciona en localhost)
```

`dist/index.html` también se abre con doble clic. En ese caso funciona todo menos la
cámara, que el navegador solo permite en https o en localhost.

## Estructura

```
src/core/       Lógica pura y testeada: ejercicios, plan, progresión, sesión, entrenador,
                estadísticas, recompensas y análisis de técnica
src/data/       IndexedDB con índices (series por ejercicio y fecha), respaldo en localStorage
src/ui/         Vistas, 3D (three.js), animación 2D, cámara (MediaPipe), modo serie
tests/          Tests con node:test
public/         Manifest, Service Worker, iconos y modelo de visión
.github/        Publicación automática en GitHub Pages
```

## Licencias

Código propio. Componentes de terceros (three.js MIT, MediaPipe Apache-2.0, datos musculares
de react-body-highlighter MIT, fuentes Barlow OFL) en `THIRD_PARTY_LICENSES.md`.

Aviso: la app orienta el entrenamiento, pero no sustituye a un profesional sanitario si hay
dolor persistente o agudo.
