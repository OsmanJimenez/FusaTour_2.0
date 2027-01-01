import { activitiesCopies } from '../../activities/activities.copies';
import { categoriesCopies } from '../../categories/categories.copies';
import { homeCopies } from '../../home/home.copies';
import { rankingCopies } from '../../ranking/ranking.copies';
import { shellCopies } from '../../shell/shell.copies';
import { Catalogue, Category, Destination, Tag } from '../models/catalogue';
import { filterDestinations, latestDestinations } from './destinations';
import { categoryLink, destinationLink, tagLink } from './links';

export const FUSATOUR_ORIGIN = 'https://fusatour.osmanjimenez.dev';
const WEBSITE_ID = `${FUSATOUR_ORIGIN}/#website`;
const WEBSITE_DESCRIPTION =
  'Guía local de lugares turísticos, parques, senderos y planes para descubrir Fusagasugá, Cundinamarca, Colombia.';

type Entry = { name: string; url: string };
type SchemaNode = Record<string, unknown>;

function absolute(parts: string[]): string {
  return `${FUSATOUR_ORIGIN}${parts.join('/')}/`;
}

function list(name: string, entries: readonly Entry[]): SchemaNode {
  return {
    '@type': 'ItemList',
    name,
    numberOfItems: entries.length,
    itemListElement: entries.map((entry, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: entry.name,
      url: entry.url,
    })),
  };
}

function destinations(name: string, entries: readonly Destination[]): SchemaNode {
  return list(name, entries.map((item) => ({
    name: item.title,
    url: absolute(destinationLink(item)),
  })));
}

function categories(name: string, entries: readonly Category[]): SchemaNode {
  return list(name, entries.map((item) => ({
    name: item.name,
    url: absolute(categoryLink(item)),
  })));
}

function activities(name: string, entries: readonly Tag[]): SchemaNode {
  return list(name, entries.map((item) => ({
    name: item.name,
    url: absolute(tagLink(item)),
  })));
}

interface StructuredDataInput {
  canonicalPath: string;
  url: string;
  description: string;
  image: string;
  catalogue: Catalogue | null;
  destination?: Destination;
  category?: Category;
  tag?: Tag;
}

/**
 * Describe the lists rendered by the public, unfiltered SSG route. The same
 * catalogue selectors are used by the visible components. Search text is
 * visitor-local UI state, not an indexable URL; it does not change this graph.
 */
export function buildStructuredData(input: StructuredDataInput): SchemaNode {
  const { canonicalPath, url, description, image, catalogue, destination, category, tag } = input;
  const website: SchemaNode = {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    name: 'FusaTour',
    url: FUSATOUR_ORIGIN + '/',
    inLanguage: 'es-CO',
    description: WEBSITE_DESCRIPTION,
  };
  const pageId = url + '#page';
  const trail: Entry[] = [{ name: shellCopies.nav.home, url: FUSATOUR_ORIGIN + '/' }];
  const mainEntities: SchemaNode[] = [];
  let name: string = homeCopies.heroTitle;
  let pageType: 'WebPage' | 'CollectionPage' = 'CollectionPage';
  let attraction: SchemaNode | undefined;

  if (destination) {
    name = destination.title;
    pageType = 'WebPage';
    trail.push({ name: shellCopies.nav.categories, url: FUSATOUR_ORIGIN + '/categorias/' });
    const destinationCategory = catalogue?.categories.find((item) => item.id === destination.categoryId);
    if (destinationCategory) {
      trail.push({ name: destinationCategory.name, url: absolute(categoryLink(destinationCategory)) });
    }
    trail.push({ name, url });
    attraction = {
      '@type': 'TouristAttraction',
      '@id': url + '#attraction',
      name: destination.title,
      ...(destination.summary ? { description: destination.summary } : {}),
      ...(destination.coverImage ? { image } : {}),
      url,
      address: { '@type': 'PostalAddress', addressLocality: 'Fusagasugá', addressCountry: 'CO' },
    };
  } else if (category) {
    name = category.name;
    trail.push({ name: shellCopies.nav.categories, url: FUSATOUR_ORIGIN + '/categorias/' }, { name, url });
    if (catalogue) mainEntities.push(destinations(name, filterDestinations(catalogue.destinations, { categoryId: category.id })));
  } else if (tag) {
    name = tag.name;
    trail.push({ name: shellCopies.nav.activities, url: FUSATOUR_ORIGIN + '/actividades/' }, { name, url });
    if (catalogue) mainEntities.push(destinations(name, filterDestinations(catalogue.destinations, { tagId: tag.id })));
  } else if (canonicalPath === '/categorias') {
    name = categoriesCopies.indexTitle;
    trail.push({ name: shellCopies.nav.categories, url });
    if (catalogue) mainEntities.push(categories(categoriesCopies.gridLabel, catalogue.categories));
  } else if (canonicalPath === '/actividades') {
    name = activitiesCopies.indexTitle;
    trail.push({ name: shellCopies.nav.activities, url });
    if (catalogue) mainEntities.push(activities(activitiesCopies.indexLabel, catalogue.tags));
  } else if (canonicalPath === '/ranking') {
    name = rankingCopies.title;
    trail.push({ name: shellCopies.nav.ranking, url });
    if (catalogue) mainEntities.push(destinations(name, filterDestinations(catalogue.destinations, { sortByRating: true })));
  } else if (canonicalPath === '/' && catalogue) {
    mainEntities.push(
      categories(homeCopies.categoryRailLabel, catalogue.categories),
      destinations(homeCopies.discoveriesTitle, latestDestinations(catalogue.destinations, 5)),
      destinations(homeCopies.catalogueTitle, filterDestinations(catalogue.destinations, { limit: 6 })),
    );
  } else {
    // The catalogue can still be loading during a client navigation.
    // Do not claim lists for unrecognized or not-yet-resolved routes.
    pageType = 'WebPage';
  }

  const breadcrumb = trail.length > 1 ? {
    '@type': 'BreadcrumbList',
    '@id': url + '#breadcrumb',
    itemListElement: trail.map((entry, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: entry.name,
      item: entry.url,
    })),
  } : undefined;

  const page: SchemaNode = {
    '@type': pageType,
    '@id': pageId,
    name,
    url,
    inLanguage: 'es-CO',
    description,
    isPartOf: { '@id': WEBSITE_ID },
    ...(breadcrumb ? { breadcrumb: { '@id': breadcrumb['@id'] } } : {}),
    ...(attraction
      ? { mainEntity: { '@id': attraction['@id'] } }
      : mainEntities.length > 0
        ? { mainEntity: mainEntities.length === 1 ? mainEntities[0] : mainEntities }
        : {}),
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [website, page, ...(attraction ? [attraction] : []), ...(breadcrumb ? [breadcrumb] : [])],
  };
}
