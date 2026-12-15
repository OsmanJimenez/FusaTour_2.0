import { readFileSync, writeFileSync } from 'node:fs';

const destinations = JSON.parse(
  readFileSync(new URL('../public/data/fusatour/destinations.json', import.meta.url), 'utf8'),
);
const source = new URL('../public/sitemap.xml', import.meta.url);
const output = new URL('../dist/fusatour/browser/sitemap.xml', import.meta.url);

function calendarDate(value) {
  if (typeof value !== 'string') return undefined;
  const match = /^(\d{4}-\d{2}-\d{2})(?:[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?$/.exec(value);
  if (!match) return undefined;
  const date = new Date(`${match[1]}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === match[1]
    ? match[1]
    : undefined;
}

// Use the catalogue's editorial dates, not the deployment time. Section
// listings have no corresponding content timestamp and stay undated.
const dates = new Map(
  destinations.map(({ slug, updatedAt, createdAt }) => [
    slug,
    [calendarDate(updatedAt), calendarDate(createdAt)].filter(Boolean).sort().at(-1),
  ]),
);
const sitemap = readFileSync(source, 'utf8').replace(
  /(<loc>https:\/\/fusatour\.osmanjimenez\.dev\/blog\/([a-z0-9-]+)\/<\/loc>)(?=<\/url>)/g,
  (loc, _tag, slug) => (dates.get(slug) ? `${loc}<lastmod>${dates.get(slug)}</lastmod>` : loc),
);
writeFileSync(output, sitemap, 'utf8');
