import { destinationMapUrl, destinationPublicUrl, trustedMapEmbed } from './tour-links';

describe('Native destination links', () => {
  it('shares a public canonical destination rather than localhost', () => {
    expect(destinationPublicUrl('monumento-lucho-herrera')).toBe(
      'https://fusatour.osmanjimenez.dev/blog/monumento-lucho-herrera/',
    );
  });
  it('allow-lists the local catalogue Google embed format', () => {
    expect(trustedMapEmbed('https://www.google.com/maps/embed?pb=test')).toBe('https://www.google.com/maps/embed?pb=test');
    expect(trustedMapEmbed('https://www.google.com.evil.test/maps/embed')).toBeNull();
    expect(trustedMapEmbed('javascript:alert(1)')).toBeNull();
    expect(trustedMapEmbed('https://www.google.com:8443/maps/embed')).toBeNull();
    expect(trustedMapEmbed('https://user@www.google.com/maps/embed')).toBeNull();
    expect(trustedMapEmbed(null)).toBeNull();
  });
  it('builds a Google Maps search link with encoded place name', () => {
    const url = new URL(destinationMapUrl('Plaza & jardín'));
    expect(url.hostname).toBe('www.google.com');
    expect(url.searchParams.get('query')).toBe('Plaza & jardín, Fusagasugá, Cundinamarca, Colombia');
  });
});
