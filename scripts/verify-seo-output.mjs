import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { readCatalogue, renderLlms } from './generate-llms.mjs';

const origin = 'https://fusatour.osmanjimenez.dev';
const dist = new URL('../dist/fusatour/browser/', import.meta.url);
const catalogue = readCatalogue();
const { content, urls } = renderLlms(catalogue);

function normalizeText(value) { return String(value).replace(/\s+/gu, ' ').trim(); }
function canonicalize(href) {
  const url = new URL(href, origin);
  if (url.origin !== origin) return url.href;
  return origin + (url.pathname.replace(/\/+$/, '') || '') + '/';
}
function visibleList(doc, selector, labelSelector) {
  return [...doc.querySelectorAll(selector)].map((el) => ({
    name: normalizeText((labelSelector ? el.querySelector(labelSelector) : el).textContent),
    url: canonicalize(el.getAttribute('href')),
  }));
}
function assertList(list, visible, label) {
  assert.equal(list['@type'], 'ItemList', label);
  assert.equal(list.numberOfItems, visible.length, label);
  assert.deepEqual(list.itemListElement, visible.map((entry, index) => ({
    '@type': 'ListItem', position: index + 1, name: entry.name, url: entry.url,
  })), label);
}

assert.equal(readFileSync(new URL('llms.txt', dist), 'utf8'), content);
const sitemap = readFileSync(new URL('sitemap.xml', dist), 'utf8');
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
assert.deepEqual([...sitemapUrls].sort(), [...urls].sort(), 'llms.txt and sitemap canonical coverage');

let itemLists = 0, attractions = 0, breadcrumbs = 0;
for (const { route, canonical } of [
  ...urls.map((url) => ({ route: new URL(url).pathname, canonical: url })),
  { route: '/descubrir/', canonical: origin + '/ranking/' },
]) {
  const html = readFileSync(new URL(route.slice(1) + 'index.html', dist), 'utf8');
  const dom = new JSDOM(html, { url: origin + route });
  try {
    const doc = dom.window.document;
    const h1 = [...doc.querySelectorAll('h1')];
    assert.equal(h1.length, 1, route);
    assert.ok(h1[0].textContent.trim(), route);
    assert.equal(doc.querySelectorAll('link[rel="canonical"]').length, 1, route);
    assert.equal(doc.querySelector('link[rel="canonical"]').getAttribute('href'), canonical, route);
    assert.equal(doc.querySelectorAll('script[type="application/ld+json"]#fusatour-structured-data').length, 1, route);
    const graph = JSON.parse(doc.getElementById('fusatour-structured-data').textContent);
    assert.equal(graph['@context'], 'https://schema.org');
    const nodes = graph['@graph'];
    const sites = nodes.filter((node) => node['@type'] === 'WebSite');
    assert.equal(sites.length, 1, route);
    assert.equal(sites[0]['@id'], origin + '/#website', route);
    assert.equal(sites[0].url, origin + '/', route);
    const page = nodes.find((node) => node['@id'] === canonical + '#page');
    assert.ok(page, route);
    assert.equal(page.url, canonical, route);
    assert.equal(page.name, normalizeText(h1[0].textContent), route);
    assert.deepEqual(page.isPartOf, { '@id': origin + '/#website' }, route);
    assert.doesNotMatch(JSON.stringify(graph), /"(aggregateRating|ratingValue|review|openingHours|priceRange|offers|FAQPage)"\s*:/, route);

    if (route.startsWith('/blog/')) {
      const destination = catalogue.destinations.find((item) => route === '/blog/' + item.slug + '/');
      assert.ok(destination, route);
      assert.equal(page['@type'], 'WebPage', route);
      const attraction = nodes.find((node) => node['@type'] === 'TouristAttraction');
      assert.ok(attraction, route);
      assert.equal(attraction.name, destination.title, route);
      assert.equal(attraction.url, canonical, route);
      assert.equal(normalizeText(attraction.description), normalizeText(doc.querySelector('.detail-hero-info p').textContent), route);
      assert.deepEqual(page.mainEntity, { '@id': attraction['@id'] }, route);
      attractions++;
    } else {
      assert.equal(page['@type'], 'CollectionPage', route);
      const mainEntities = Array.isArray(page.mainEntity) ? page.mainEntity : [page.mainEntity];
      const selectors = route === '/'
        ? [['.category-rail a', 'span'], ['.discoveries-grid .discovery-card', 'h3'], ['.destination-list .destination-entry h2 a', null]]
        : route === '/categorias/'
          ? [['.routes-stage .route-card', 'h2']]
          : route === '/actividades/'
            ? [['.activity-index .activity-card a', 'span']]
            : [['.destination-list .destination-entry h2 a', null]];
      assert.equal(mainEntities.length, selectors.length, route);
      selectors.forEach(([selector, labelSelector], index) => {
        assertList(mainEntities[index], visibleList(doc, selector, labelSelector), route + ' ' + selector);
        itemLists++;
      });
    }

    const crumb = nodes.find((node) => node['@type'] === 'BreadcrumbList');
    if (route === '/') assert.equal(crumb, undefined);
    else {
      assert.ok(crumb, route);
      assert.deepEqual(page.breadcrumb, { '@id': crumb['@id'] }, route);
      const linked = new Set([...doc.querySelectorAll('a[href]')].map((el) => canonicalize(el.getAttribute('href'))));
      assert.equal(crumb.itemListElement.at(-1).item, canonical, route);
      crumb.itemListElement.forEach((entry, index) => {
        assert.equal(entry.position, index + 1, route);
        assert.ok(entry.name, route);
        assert.ok(entry.item === canonical || linked.has(entry.item), route + ' missing visible breadcrumb link: ' + entry.item);
      });
      breadcrumbs++;
    }
  } finally {
    dom.window.close();
  }
}
console.log(`[verified] ${urls.length} canonical SSG pages + alias, ${itemLists} visible ItemLists, ${attractions} TouristAttraction nodes, ${breadcrumbs} BreadcrumbLists; llms/sitemap exact`);
