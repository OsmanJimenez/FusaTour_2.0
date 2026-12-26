# FusaTour Android (evaluación técnica 0.1.0)

FusaTour conserva su repositorio independiente, sus 19 destinos, categorías, actividades,
4 panoramas y fotografías originales. El sitio no cambia de dominio ni de mecanismo SSG/GitHub Pages.
La variante Android empaqueta una compilación Angular CSR local; no depende de abrir la web remota.

## Compilar

- Node.js 24 (npm 11), JDK **21 completo** (con `javac`), Android SDK platform **37.0** y Build Tools **36.0.0**.
- Capacitor core/Android/CLI **9.2.1**, plugins oficiales App/Browser/Share **9.0.3** (MIT);
  Android Gradle Plugin 9.4.1 y wrapper Gradle 9.8.2 con checksum oficial.
- Identidad: `dev.osmanjimenez.fusatour`, `versionCode 1`, `versionName 0.1.0`, `minSdk 26`, `targetSdk 37`.

```sh
npm ci
npm test -- --watch=false
npm run build          # Web SSG, no cambia el pipeline de Pages
npm run android:sync   # SPA local + cap sync
npm run android:apk    # Sin claves; APK de depuración (incluye compilación y sync)
```

Salida: `android/app/build/outputs/apk/debug/app-debug.apk`.
El workflow **Validate Android APK** ejecuta las pruebas y compila un APK debug
en PRs afectados y manualmente; adjunta el APK como artefacto del workflow,
no como archivo del repositorio ni como publicación en Play Store.
Este artefacto se firma con certificado de depuración: **no apto para distribuir en Play**.

Para preparar un AAB de lanzamiento: `npm run android:aab` (sin configuración de
firma incluida). Generar el firmado desde Android Studio o con la configuración
privada del propietario; nunca guardar claves o credenciales en Git. Validar la
versión, nivel API y requisitos vigentes en [Play Console Help](https://support.google.com/googleplay/android-developer/)
antes de iniciar pruebas cerradas. No hay enlaces de inscripción ni de publicación creados.

## Validación visual reproducible

Para probar el bundle Android como una SPA en Chromium (no equivale a WebView nativo), instala Playwright Python y Pillow en un entorno propio, luego `python -m playwright install chromium` y `python scripts/test-android-preview.py` tras compilar `npm run build:android`. Es posible indicar una instalación local con `PLAYWRIGHT_CHROMIUM_EXECUTABLE`. Las capturas solo se regeneran con `--write-screenshots`; el test bloquea red externa, incluido el Google Maps que solicita deliberadamente para verificar que no se carga antes del consentimiento.

## Decisiones móviles

- Punto de entrada Android independiente `src/main.android.ts`; el target
  `fusatour:native` no modifica prerenderización, SEO, rutas ni sitemap web.
- El origen local usa `/` y sus propios archivos. No configurar `server.url`.
- Atrás nativo: fullscreen → campo de escritura → modal/galería → historial de
  rutas → Inicio si se abrió una ruta sin historial → minimizar desde Inicio.
  La integración del gesto predictivo y el comportamiento del teclado en
  hardware quedan pendientes de prueba real.
- SystemBars de Capacitor con contraste ajustado al tema e insets nativos; la
  variante Android contiene el viewport dentro de las barras del sistema.
  Tema del sistema en primer inicio, con elección clara/oscura persistida
  desde el control existente. No sustituye la revisión de áreas seguras físicas.
- Home y detalle más compactos en móvil, controles principales de 48px,
  navegación existente, colores de marca ajustados para contraste y modo de
  movimiento reducido. Se preserva el comportamiento original de Atralume.
- Share usa menú nativo con la **URL pública canónica**, nunca la URL
  de WebView localhost. Se comparte únicamente cuando el visitante lo solicita.
- Los mapas originales Google se mantienen. En Android, el iframe no se carga
  hasta pulsar «Mostrar mapa aquí»; también se puede abrir Google Maps en
  pestaña del navegador mediante búsqueda por nombre del destino.
- Los panoramas usan el Photo Sphere Viewer existente, con interacción táctil
  y giroscopio cuando Android/WebView y hardware lo permitan.

## Datos, permisos y red

Catálogo, fotografías y panoramas son archivos locales incluidos en APK.
No hay cuentas, backend, SDK de anuncios ni analítica configurada.
Tema y tamaño de lectura se guardan en almacenamiento local del origen WebView;
son preferencias pequeñas y no se sincronizan con las de la PWA o el navegador.
Los permisos y datos no se migran desde una instalación del sitio/PWA.

El único permiso de red necesario de la app es `INTERNET`, para el mapa Google
opcional, con tráfico HTTP en claro deshabilitado. No solicita ubicación,
cámara, micrófono, almacenamiento amplio ni notificaciones. No habilita backups
Android automáticos. Share de URL no necesita acceso a archivos y el proveedor
de archivos no expone almacenamiento externo. No hay secretos ni firma
de producción incluidos. Los mapas y sitios externos requieren conexión y
sus proveedores reciben datos técnicos normales de sus peticiones.

## Criterios de incorporación posterior a Store

**No editamos el repositorio del catálogo Store desde esta migración**.
Registro externo futuro: slug `fusatour`, URL demo
`https://fusatour.osmanjimenez.dev/`, versión 0.1.0, Android + Web,
categoría Viajes/Exploración, icono y capturas propios en `marketing/`,
política individual con el contenido propuesto en `marketing/store/PRIVACY.md`.
Los enlaces de Google Play y beta permanecen vacíos hasta que existan.
Mantener estado de desarrollo/evaluación hasta la revisión de las puertas Store.
No copiar el repositorio ni la app al monorepo; Store referencia la demo pública.

Los nuevos contratos generales de Store se leyeron en su revisión
`4e8bc98f06320dea6d5f50132ba3ecc6bdfeb6f4` (README, 01–06 y 5 perfiles).
Este cambio es la adaptación Android de un producto ya publicado, no un
rediseño completo ni una certificación de puertas. El mapa externo requiere red
por naturaleza, y no se declara que FusaTour cumpla el requisito absoluto de
cero solicitudes externas. Las capturas de Chromium se etiquetan como
previsualizaciones web de la variante Android. No hay scorecard >=85
certificado, preparación de Play final ni validación en teléfono físico.
