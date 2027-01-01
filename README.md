# FusaTour 2.0

> **Guía turística digital interactiva y recorridos panorámicos 360° de Fusagasugá, Cundinamarca.**

[![Live Site](https://img.shields.io/badge/Live-fusatour.osmanjimenez.dev-0EA5E9?logo=googlechrome&logoColor=white)](https://fusatour.osmanjimenez.dev/)
[![Angular](https://img.shields.io/badge/Angular-22%20SSG-dd0031?logo=angular)](https://angular.dev/)
[![Design System](https://img.shields.io/badge/Design%20System-Atralume-8B5CF6)](https://atralume.osmanjimenez.dev/)
[![360° Viewer](https://img.shields.io/badge/360%C2%B0-Photo%20Sphere%20Viewer-0284C7)](https://photo-sphere-viewer.js.org/)
[![License: MIT](https://img.shields.io/github/license/OsmanJimenez/FusaTour_2.0.svg)](LICENSE)

**FusaTour 2.0** es la reimaginación moderna de [FusaTour](https://github.com/OsmanJimenez/FusaTour) construida como una aplicación web estática (SSG) ultrarrápida con **Angular 22** y el sistema de diseño **Atralume**. Permite explorar **19 destinos turísticos**, **3 categorías patrimoniales** y **10 actividades locales** de Fusagasugá con visores panorámicos 360°, soporte de giroscopio móvil, mapas embebidos y cero dependencia de servidor.

---

## Tabla de contenidos

- [Características principales](#características-principales)
- [Arquitectura estática (Zero-Backend)](#arquitectura-estática-zero-backend)
- [Stack tecnológico](#stack-tecnológico)
- [Inicio rápido](#inicio-rápido)
- [Scripts disponibles](#scripts-disponibles)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Despliegue](#despliegue)
- [Licencia y autor](#licencia-y-autor)

---

## Características principales

- **Catálogo cultural de Fusagasugá:** 19 destinos con reseña histórica, galería fotográfica real, ubicación y actividades relacionadas.
- **Visor panorámico 360° interactivo:** recorrido inmersivo con `@photo-sphere-viewer/core` y soporte de giroscopio móvil (`@photo-sphere-viewer/gyroscope-plugin`).
- **Navegación completa:** inicio, explorador por categorías, ranking de destinos imperdibles, catálogo de actividades, ficha detallada de destino y escáner QR.
- **Búsqueda y descubrimiento:** filtros rápidos, mapa embebido y opciones nativas para compartir cada lugar.
- **Accesibilidad e inclusión:** controles con nombre accesible, foco visible, contraste verificado, ajuste de tamaño de lectura y tema claro/oscuro persistido localmente en el dispositivo.
- **Diseño móvil primero:** pensado para planear salidas o consultar destinos directamente mientras recorres la ciudad.

---

## Arquitectura estática (Zero-Backend)

FusaTour 2.0 elimina la necesidad de servidores o bases de datos remotas:

- Todo el contenido estructurado (destinos, categorías, actividades e imágenes reales) se sirve desde archivos JSON locales y activos estáticos en `public/`.
- Pre-renderizado con **Angular SSR/SSG** para tiempos de carga inmediatos y SEO optimizado.
- Preferencias del visitante (tema y lectura) almacenadas exclusivamente en el navegador del usuario.

---

## Stack tecnológico

| Capa | Tecnologías |
| --- | --- |
| **Framework** | Angular 22, Angular SSR/SSG, TypeScript 6, RxJS |
| **UI & Design System** | `@osmanjimenez/atralume`, Taiga UI 5 |
| **Visor 360°** | `@photo-sphere-viewer/core`, `@photo-sphere-viewer/gyroscope-plugin` |
| **Calidad & Testing** | Vitest 5, JSDOM, Prettier |
| **Hosting** | GitHub Pages con dominio propio (`fusatour.osmanjimenez.dev`) |

---

## Inicio rápido

```bash
git clone https://github.com/OsmanJimenez/FusaTour_2.0.git
cd FusaTour_2.0
npm install
npm start
```

Abre **[http://localhost:4200](http://localhost:4200)** en tu navegador.

---

## Scripts disponibles

| Comando | Descripción |
| --- | --- |
| `npm start` | Inicia el servidor local de desarrollo (`ng serve`) |
| `npm run build` | Compila el proyecto para producción |
| `npm run test:seo` | Valida el índice llms.txt generado a partir del catálogo |
| `npm run watch` | Compila en modo observador para desarrollo |
| `npm test` | Ejecuta las pruebas unitarias con Vitest (`ng test`) |
| `npm run android:sync` | Genera la variante Android local y sincroniza plugins |
| `npm run android:apk` | Compila un APK debug |
| `npm run android:aab` | Genera el bundle release sin credenciales añadidas |

---

## Android (APK de evaluación)

El mismo proyecto genera una app Android local mediante Capacitor 9, sin reemplazar la web SSG. Ejecuta `npm run android:apk` con JDK 21 y SDK Android 37.0. Consulta [compilación, permisos, pruebas y preparación de distribución](docs/ANDROID.md). El [workflow de Android](.github/workflows/android.yml) verifica APK offline y AOSP real, incluido LiveUpdate opt-in con fixtures efímeros no publicables. La publicación automática por marcador histórico se suspende; la release pública anterior no cambia. La nueva distribución requiere certificado persistente y flag explícito del propietario. Véase [LiveUpdate y pack local](docs/LIVEUPDATE_FUSATOUR.md).

## Estructura del proyecto

```text
FusaTour_2.0/
├── public/                 # Datos JSON locales (public/data/fusatour), fotos 360° y CNAME
├── src/                    # Aplicación Angular 22 (páginas, componentes, servicios, estilos)
├── PRODUCT.md              # Definición de producto, alcance y principios UX
├── angular.json            # Configuración de compilación y SSG
└── .github/workflows/      # Despliegue automatizado (deploy.yml)
```

---

## Descubrimiento y datos estructurados

La compilación web genera `public/llms.txt` automáticamente desde los JSON del catálogo (categorías, actividades y fichas). El paso posterior a SSG verifica todas las rutas canónicas, igualdad de cobertura con el sitemap y que los datos estructurados corresponden a las listas y enlaces realmente renderizados. Actualiza los datos y las rutas prerenderizadas/sitemap cuando se incorpore un destino; la compilación no permite publicar enlaces a fichas inexistentes. No se añaden reseñas, valoraciones agregadas, horarios ni otros datos sin respaldo.

## Despliegue

- **Sitio en producción:** [https://fusatour.osmanjimenez.dev/](https://fusatour.osmanjimenez.dev/)
- **Pipeline:** GitHub Actions (`.github/workflows/deploy.yml`) hacia GitHub Pages con costo **USD 0/mes**.

---

## Licencia y autor

Distribuido bajo licencia [MIT](LICENSE).

**Osman Armando Jiménez Cortés**  
[Portafolio](https://osmanjimenez.com/) · [GitHub](https://github.com/OsmanJimenez)
