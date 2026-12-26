# Validación de adaptación Android 0.1.0 · 26/12/2026

**Estado: APK debug compilado y verificable, no distribución comercial aprobada.**
Base de FusaTour 2.0: `8752987078e2e4acce799ec57423ddbbfe642728`.
Sin cambios en Apps Factory/Store, sin publicación, sin firma release.

## Evidencia ejecutada

| Validación | Resultado |
|---|---|
| Base original antes de cambios | 2/2 tests y SSG de 37 rutas correctos |
| `npm test -- --watch=false` | 8/8 tests en 3 archivos, incluidas 6 pruebas nuevas de decisión Atrás, cierre de modal, enlaces canónicos y allowlist de Google Maps |
| `npm run build` | 37 rutas SSG prerenderizadas; sitemap de producción sigue estampando fechas editoriales |
| `npm run android:sync` | Compilación SPA nativa con base `/` y sincronización de App/Browser/Share |
| Chromium 158.0.8127.0 con Playwright | 8 combinaciones reales: 320, 390, 768 y 1440px × claro/oscuro, sin overflow horizontal ni errores JS en los flujos ejecutados |
| `gradlew :app:assembleDebug :app:assembleDebugAndroidTest --no-daemon` | Build final exitoso; APK principal e instrumentation APK compilados con Temurin JDK 21.0.13.1+2, Gradle 9.8.2, AGP 9.4.1, SDK37.0/build-tools36.0.0 |
| Integridad del APK | 4.535/4.535 archivos de la SPA compilada coinciden por SHA-256 con los empaquetados, incluidas imágenes con nombres Unicode |
| Firma y manifest | Firma **debug v2** verificada; ID dev.osmanjimenez.fusatour, versión 0.1.0 (1), min26/target37; backup y HTTP claro deshabilitados; ajuste nativo de teclado declarado |
| Iconografía y capturas | 512×512 RGBA (7.191 bytes), feature graphic 1024×500 RGB; 4 capturas reales del bundle, 780×1560 WebP (inicio, panorama, búsqueda, ficha oscura) |

APK local de evaluación: 92.623.514 bytes; SHA-256
`cc589b3a6556152a27d4bf3759c2b1a746477767748cccb6f1faed332dc934f1`.
No guardar APK en Git. Una compilación nueva puede cambiar el hash (firma debug
o tiempo de compilación); verifica siempre la salida de su propia ejecución.

El script reproducible `scripts/test-android-preview.py` ejercita navegación
real a categorías, búsqueda «Lucho» en ranking, detalle de destino, preferencia
de tamaño de lectura persistente tras recarga, canvas WebGL del panorama, tema
y autorización explícita del iframe de Google. Bloquea red externa en esta prueba:
antes de pulsar el mapa no hubo peticiones externas; al pulsarlo aparece el
iframe y puede ocultarse. No prueba el servicio de Google Maps en vivo ni la
APK en un WebView. Las capturas fueron inspeccionadas y motivaron correcciones
del título demasiado grande, botones de selector panorámico truncados,
superposición visual del toolbar con navegación fija, lista de resultados y
scrollbar Taiga de escritorio.

La compilación web y Android conserva el warning de presupuesto inicial que
ya existía (base 1,09 MB; web final ~1,10 MB, Android ~1,11 MB; límite de error
1,2 MB), sin relajar el presupuesto. Primer intento Android local con solo JRE
falló por no disponer de compilador Java; se repitió con JDK completo y pasó.

## Seguridad y licencias

`npm audit --omit=dev` sobre el lockfile original y el nuevo registró el
mismo conjunto de **14 avisos (8 altos, 6 moderados, 0 críticos)**, sin avisos
nuevos. Atralume/Taiga y dependencias transitivas (parse5, domutils, css-what,
minimatch, ts-morph, ng-morph) son los componentes señalados. Algunas
correcciones requieren actualización de dependencias heredadas; **no se
afirma que sean inocuas ni que estén resueltas**. Revisarlas con el titular
antes de distribución; no usar `npm audit fix --force` en una migración de APK.

Plugins nuevos oficiales Capacitor MIT; wrapper Java/Gradle/AndroidX bajo
licencias OSS de su ecosistema. No se añadió servicio de pago ni SDK de
analítica/anuncios. Los recursos gráficos parten de la marca y fotografía
ya presentes en el propio repositorio; confirmar derechos individuales de
fotos y panoramas antes de distribución comercial.

Manifest empaquetado: `INTERNET` para carga opcional de mapa, más permiso de
firma interno AndroidX
`dev.osmanjimenez.fusatour.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`.
No hay permisos amplios de archivos/cámara/micrófono/GPS/AD_ID.
Amplio acceso de FileProvider de ejemplo eliminado (solo caché privada).
El iframe usa HTTPS de www.google.com/maps/embed, sin credenciales ni puerto
arbitrario. `bodyHtml` sigue renderizado por binding Angular con sanitización
normal. No se incluye firma de producción, secretos ni archivos de entorno.

## Pendientes para pruebas móviles/Store

No hay dispositivo Android ni KVM en este entorno. Los tests de instrumentación
se compilaron pero **no se ejecutaron**. En Android Studio, emulador o teléfono:

1. Instalar el APK debug, abrir sin conexión y recorrer destinos/categorías,
   cambiar panorama y comprobar carga de cada escena y transición.
2. Verificar Atrás con teclado sobre búsqueda, galería abierta, pantalla
   completa, rutas secundarias y en Inicio; comprobar gesto predictivo.
3. Confirmar giroscopio, interacción de dos dedos y descarga de panorama
   ofrecida por el visor (funcionalidad WebView aún no certificada).
4. Alternar claro/oscuro, rotación, teclado, gesture/nav bar y áreas seguras;
   ajustar lectura, cerrar proceso y reabrir; revisar TalkBack.
5. En una ficha, validar que la persistencia es local, compartir URL pública
   por menú nativo, abrir/cerrar Google Maps con conexión y comprobar
   comportamiento sin red. Verificar una galería y el enlace de portafolio.
6. Ejecutar `cd android && ./gradlew :app:connectedDebugAndroidTest` con un
   dispositivo/emulador autorizado. Obtener capturas físicas y validar
   acceso a Play Console, permisos, Data Safety, firma AAB y política pública.

Store exige benchmark, revisión multidisciplinaria y scorecard >=85 antes
de clasificar **lista para pruebas**. Esta adaptación de un sitio ya publicado
no implica aprobación de esos requisitos: el mapa necesita red opcional;
faltan pruebas físicas, evaluación completa de dependencias, benchmark y
scorecard independiente. No hay certificación 100% offline ni se registró
ninguna ficha de Store. Aún no se han validado AAB release ni Play Console.

## Preparación de prerelease pública debug (sin publicación en esta revisión)

- Marcador explícito `android/debug-release.json`: preview 1 de versión 0.1.0.
  Se valida la correspondencia del paquete, versión, manifest debuggable y
  certificado Android Debug con el APK real de evaluación; en local el SHA-256
  reproducido fue el indicado arriba y se prepararon APK + SHA256.txt.
- `node --test scripts/android-debug-release.test.mjs`: **9/9** pruebas en Node,
  incluidas negativa a identidad/firma/SDK incorrectos, tags/drafts existentes,
  assets alterados, estados/digests de release y evidencia de ejecución.
- Se comprobó localmente que el script de publicación rechaza un contexto PR
  antes de iniciar una operación de red. En una simulación sin llamadas a
  GitHub, usando el APK real y un CLI de prueba, se validó el orden: registro
  del tag exacto, borrador prerelease, hashes de ambos assets y publicación;
  un tag conflictivo fue rechazado sin escribir ningún ref ni release.
  Eso **no** certifica que exista una prerelease real.
- El workflow de PR/ejecución manual conserva compilación verificada y token
  de solo lectura. Solo un push a main que cambie el marcador puede activar
  el job de publicación, con permiso contents:write aislado.
- La prueba instrumentada del catálogo se ejecutará en KVM estándar AOSP
  API35 (o API34 si no está disponible la primera imagen). Se verificó
  el camino local sin KVM: el script genera status=unavailable y motivo
  no-kvm, sin pretender una prueba ejecutada. La CI real deberá reportar
  resultado de emulador o indisponibilidad en sus logs y notas de release.
  Cualquier fallo tras completar el arranque e intentar instalación/pruebas
  bloquea la publicación. El smoke instrumentado y aceptación de inicio de
  MainActivity no sustituyen pruebas de interfaz/hardware físico.
- El artefacto de distribución será una prerelease debug temporal
  (no latest, no Play Store, no firma de producción). La ejecución que
  publique realmente el tag y sus assets es posterior a la aprobación y
  merge del cambio de marcador. No se agregó APK a Git ni se modificó Store.
