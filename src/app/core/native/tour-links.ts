/** Never distribute an Android WebView's https://localhost origin. */
export function destinationPublicUrl(slug: string): string {
  return `https://fusatour.osmanjimenez.dev/blog/${encodeURIComponent(slug)}/`;
}

export function trustedMapEmbed(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && url.hostname === 'www.google.com' &&
      url.pathname === '/maps/embed' && !url.username && !url.password && !url.port
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function destinationMapUrl(title: string): string {
  const url = new URL('https://www.google.com/maps/search/');
  url.searchParams.set('api', '1');
  url.searchParams.set('query', `${title}, Fusagasugá, Cundinamarca, Colombia`);
  return url.href;
}
