import { Catalogue, Destination } from '../models/catalogue';
import { buildStructuredData, FUSATOUR_ORIGIN } from './structured-data';

const categories = [{ id: 1, name: 'EcoTurismo', image: null }, { id: 2, name: 'Monumentos', image: null }];
const tags = [{ id: 1, name: 'Educación Ambiental', image: null }, { id: 2, name: 'Fotografia', image: null }];
function destination(id: number): Destination {
  return {
    id, slug: 'destino-' + id, title: 'Destino ' + id, categoryId: id % 2 ? 1 : 2,
    tagIds: id % 2 ? [1, 2] : [2], coverImage: 'foto.webp', gallery: [], supplementaryPhotos: [],
    summary: 'Descripción pública ' + id, bodyHtml: null, additionalContent: null,
    publishedAt: `2026-12-0${id}T00:00:00Z`, rating: id, artist: null, accentColor: null,
    mapEmbedUrl: null, scene: null,
  };
}
const catalogue: Catalogue = { categories, tags, destinations: Array.from({ length: 7 }, (_, i) => destination(i + 1)), immersiveTours: [] };

function graph(path: string, options: Partial<Parameters<typeof buildStructuredData>[0]> = {}) {
  const url = FUSATOUR_ORIGIN + (path === '/' ? '/' : path + '/');
  return buildStructuredData({ canonicalPath: path, url, description: 'Descripción', image: FUSATOUR_ORIGIN + '/images/foto.webp', catalogue, ...options })['@graph'] as Array<Record<string, any>>;
}
function listNames(list: any): string[] { return list.itemListElement.map((item: any) => item.name); }

describe('Structured data for public catalogue routes', () => {
  it('preserves the stable website identity and describes the three visible home lists only', () => {
    const [site, page] = graph('/');
    expect(site).toMatchObject({ '@type': 'WebSite', '@id': FUSATOUR_ORIGIN + '/#website', url: FUSATOUR_ORIGIN + '/' });
    expect(page['@type']).toBe('CollectionPage');
    expect(page['isPartOf']).toEqual({ '@id': site['@id'] });
    expect(page['mainEntity'].map((list: any) => list.numberOfItems)).toEqual([2, 5, 6]);
    expect(listNames(page['mainEntity'][1])).toEqual(['Destino 7', 'Destino 6', 'Destino 5', 'Destino 4', 'Destino 3']);
    expect(listNames(page['mainEntity'][2])).toEqual(['Destino 1', 'Destino 2', 'Destino 3', 'Destino 4', 'Destino 5', 'Destino 6']);
    expect(page['breadcrumb']).toBeUndefined();
  });

  it('uses category and activity route links, exact filtered lists and ranking order', () => {
    const [, categoryIndex] = graph('/categorias');
    expect(listNames(categoryIndex['mainEntity'])).toEqual(['EcoTurismo', 'Monumentos']);
    expect(categoryIndex['mainEntity'].itemListElement[0].url).toBe(FUSATOUR_ORIGIN + '/categorias/ecoturismo/');
    const [, activityIndex] = graph('/actividades');
    expect(activityIndex['mainEntity'].itemListElement[0].url).toBe(FUSATOUR_ORIGIN + '/actividades/educacion-ambiental/');
    const [, category] = graph('/categorias/ecoturismo', { category: categories[0] });
    expect(listNames(category['mainEntity'])).toEqual(['Destino 1', 'Destino 3', 'Destino 5', 'Destino 7']);
    const [, activity] = graph('/actividades/educacion-ambiental', { tag: tags[0] });
    expect(listNames(activity['mainEntity'])).toEqual(['Destino 1', 'Destino 3', 'Destino 5', 'Destino 7']);
    const ranking = graph('/ranking');
    expect(listNames(ranking[1]['mainEntity'])).toEqual(['Destino 7', 'Destino 6', 'Destino 5', 'Destino 4', 'Destino 3', 'Destino 2', 'Destino 1']);
    expect(JSON.stringify(ranking)).not.toMatch(/aggregateRating|ratingValue|reviewCount/);
  });

  it('retains an attraction with visible facts and a navigable parent route trail', () => {
    const d = catalogue.destinations[0];
    const [site, page, attraction, breadcrumb] = graph('/blog/' + d.slug, { destination: d });
    expect(site['url']).toBe(FUSATOUR_ORIGIN + '/');
    expect(page['@type']).toBe('WebPage');
    expect(attraction).toMatchObject({ '@type': 'TouristAttraction', name: d.title, description: d.summary });
    expect(page['mainEntity']).toEqual({ '@id': attraction['@id'] });
    expect(breadcrumb['itemListElement'].map((item: any) => item.item)).toEqual([
      FUSATOUR_ORIGIN + '/', FUSATOUR_ORIGIN + '/categorias/',
      FUSATOUR_ORIGIN + '/categorias/ecoturismo/', attraction['url'],
    ]);
  });

  it('does not invent lists before a route catalogue is available', () => {
    const [, page] = graph('/ranking', { catalogue: null });
    expect(page['mainEntity']).toBeUndefined();
  });
});
