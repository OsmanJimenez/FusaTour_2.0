import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { slugify } from '../src/app/core/utils/slugify.ts';

const origin = 'https://fusatour.osmanjimenez.dev';
const dataDir = new URL('../public/data/fusatour/', import.meta.url);
const output = new URL('../public/llms.txt', import.meta.url);
const safeSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function readCatalogue() {
  const read = (file) => JSON.parse(readFileSync(new URL(file + '.json', dataDir), 'utf8'));
  return { categories: read('categories'), tags: read('tags'), destinations: read('destinations') };
}

function text(value) {
  if (typeof value !== 'string' || !value.trim()) throw Error('Missing llms.txt text');
  return value.replace(/\s+/gu, ' ').trim().replace(/[\\`*_[\]<>]/g, '\\$&');
}

function link(name, path, description) {
  return `- [${text(name)}](${origin}${path}): ${text(description)}`;
}

function labelled(entries, kind) {
  const ids = new Set(), slugs = new Set();
  return entries.map((entry) => {
    const slug = slugify(entry.name);
    if (!Number.isSafeInteger(entry.id) || ids.has(entry.id) || !safeSlug.test(slug) || slugs.has(slug)) {
      throw Error('Invalid or duplicate ' + kind + ': ' + entry.name);
    }
    ids.add(entry.id); slugs.add(slug);
    return { ...entry, slug };
  });
}

export function renderLlms(catalogue) {
  const categories = labelled(catalogue.categories, 'category');
  const tags = labelled(catalogue.tags, 'activity');
  const { destinations } = catalogue;
  const destinationSlugs = new Set();
  const countText = (count, singular, plural) => count + " " + (count === 1 ? singular : plural);
  const categoryIds = new Set(categories.map((item) => item.id));
  const tagIds = new Set(tags.map((item) => item.id));
  for (const destination of destinations) {
    if (!safeSlug.test(destination.slug) || destinationSlugs.has(destination.slug) ||
        !categoryIds.has(destination.categoryId) || !Array.isArray(destination.tagIds) ||
        destination.tagIds.some((id) => !tagIds.has(id))) {
      throw Error('Invalid destination in llms.txt catalogue: ' + destination.slug);
    }
    destinationSlugs.add(destination.slug);
  }

  const urls = ['/', '/categorias/', '/ranking/', '/actividades/',
    ...categories.map((item) => '/categorias/' + item.slug + '/'),
    ...tags.map((item) => '/actividades/' + item.slug + '/'),
    ...destinations.map((item) => '/blog/' + item.slug + '/'),
  ].map((path) => origin + path);

  const lines = [
    '# FusaTour 2.0',
    '',
    '> Guía turística digital de Fusagasugá, Cundinamarca, Colombia. Reúne destinos culturales y naturales, fotografías, recorridos panorámicos interactivos de 360°, actividades y ubicación.',
    '',
    `El catálogo actual contiene ${destinations.length} destinos, ${categories.length} categorías y ${tags.length} actividades. La web estática usa Angular y Atralume; sirve el contenido desde archivos locales y conserva las preferencias de lectura y tema en el navegador. No requiere cuenta para consultar destinos. Los mapas embebidos pueden depender de servicios externos. Los recorridos panorámicos admiten navegación táctil y giroscopio en dispositivos compatibles.`,
    '',
    '## Explorar Fusagasugá',
    '',
    link('Inicio', '/', 'Introducción y descubrimiento de destinos.'),
    link('Categorías', '/categorias/', 'Clasificación de atractivos turísticos.'),
    ...categories.map((item) => link(item.name, '/categorias/' + item.slug + '/', `${countText(destinations.filter((d) => d.categoryId === item.id).length, "destino", "destinos")} en esta categoría del catálogo.`)),
    link('Actividades', '/actividades/', 'Exploración de destinos por intereses.'),
    link('Ranking', '/ranking/', 'Listado de destinos ordenado por la valoración registrada en el catálogo.'),
    '',
    '## Actividades del catálogo',
    '',
    ...tags.map((item) => link(item.name, '/actividades/' + item.slug + '/', `${countText(destinations.filter((d) => d.tagIds.includes(item.id)).length, "destino asociado", "destinos asociados")} a esta actividad.`)),
    '',
  ];
  for (const category of categories) {
    const entries = destinations.filter((destination) => destination.categoryId === category.id);
    if (!entries.length) continue;
    lines.push(
      '## Fichas de ' + text(category.name), '',
      ...entries.map((destination) => link(destination.title, '/blog/' + destination.slug + '/',
        destination.summary || 'Ficha del destino en la categoría ' + category.name + '.')),
      '',
    );
  }
  lines.push(
    '## Documentación', '',
    '- [README de FusaTour 2.0](https://github.com/OsmanJimenez/FusaTour_2.0/blob/main/README.md): arquitectura estática, funciones web y variante Android de evaluación.',
    '- [Código fuente](https://github.com/OsmanJimenez/FusaTour_2.0): aplicación moderna, separada del proyecto Laravel original.',
    '',
    '## Optional', '',
    '- [FusaTour v1](https://github.com/OsmanJimenez/FusaTour): antecedente académico desarrollado con Laravel y A-Frame.',
    '',
  );
  return { content: lines.join('\n'), urls };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { content, urls } = renderLlms(readCatalogue());
  writeFileSync(output, content, 'utf8');
  console.log(`[verified] llms.txt: ${urls.length} canonical catalogue pages`);
}
