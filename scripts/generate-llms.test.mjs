import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { readCatalogue, renderLlms } from './generate-llms.mjs';

const catalogue = readCatalogue();
const origin = 'https://fusatour.osmanjimenez.dev';

test('llms.txt covers each catalogue destination, category and activity exactly once', () => {
  const { content, urls } = renderLlms(catalogue);
  assert.equal(urls.length, 4 + catalogue.categories.length + catalogue.tags.length + catalogue.destinations.length);
  assert.equal(new Set(urls).size, urls.length);
  assert.equal(urls.filter((url) => url.startsWith(origin + '/blog/')).length, catalogue.destinations.length);
  for (const url of urls) assert.equal(content.split('](' + url + ')').length - 1, 1, url);
  for (const destination of catalogue.destinations) assert.ok(content.includes(origin + '/blog/' + destination.slug + '/'));
  assert.match(content, /^# FusaTour 2.0\n\n> /);
  assert.doesNotMatch(content, /\b1 destinos\b/);
  assert.equal(content, readFileSync(new URL('../public/llms.txt', import.meta.url), 'utf8'));
  assert.deepEqual(renderLlms(catalogue), { content, urls });
});

test('a new actual catalogue item appears automatically without changing the generator', () => {
  const added = { ...catalogue.destinations[0], id: 999, slug: 'future-fixture',
    title: 'Ficha [de prueba]', summary: 'Resumen de prueba', tagIds: [] };
  const next = renderLlms({ ...catalogue, destinations: [...catalogue.destinations, added] });
  assert.ok(next.urls.includes(origin + '/blog/future-fixture/'));
  assert.ok(next.content.includes('Ficha \\[de prueba\\]'));
  assert.ok(next.content.includes('Resumen de prueba'));
});

test('invalid or duplicate slugs and unknown category/activity references fail', () => {
  const d = catalogue.destinations[0];
  for (const invalid of [{ ...d, slug: '../bad' }, { ...d, categoryId: 9999 },
    { ...d, tagIds: [9999] }]) assert.throws(() => renderLlms({ ...catalogue, destinations: [invalid] }));
  assert.throws(() => renderLlms({ ...catalogue, destinations: [d, d] }));
});
