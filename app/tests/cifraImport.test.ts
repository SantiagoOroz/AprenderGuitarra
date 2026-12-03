import { describe, expect, it } from 'vitest';
import {
  bookmarkletHref,
  cifraClubSearchUrl,
  isCifraClubUrl,
  readHashPayload,
} from '../src/library/cifraImport';

describe('isCifraClubUrl', () => {
  it('accepts Cifra Club pages on both domains and any subdomain', () => {
    expect(isCifraClubUrl('https://www.cifraclub.com.br/intoxicados/fuego/')).toBe(true);
    expect(isCifraClubUrl('http://cifraclub.com/artista/cancion/')).toBe(true);
    expect(isCifraClubUrl('https://m.cifraclub.com.br/x/')).toBe(true);
  });

  it('rejects other sites, other schemes and text that is not a URL', () => {
    expect(isCifraClubUrl('https://www.google.com/search?q=cifraclub.com.br')).toBe(false);
    expect(isCifraClubUrl('https://evilcifraclub.com.br.example.org/')).toBe(false);
    expect(isCifraClubUrl('javascript:alert(1)//cifraclub.com.br')).toBe(false);
    expect(isCifraClubUrl('no es un link')).toBe(false);
    expect(isCifraClubUrl('')).toBe(false);
  });
});

describe('cifraClubSearchUrl', () => {
  it('encodes the query into the search page', () => {
    expect(cifraClubSearchUrl('Andrés Calamaro')).toBe(
      'https://www.cifraclub.com.br/?q=Andr%C3%A9s%20Calamaro',
    );
  });
});

describe('readHashPayload', () => {
  function hashOf(payload: object): string {
    return '#cifra=' + encodeURIComponent(JSON.stringify(payload));
  }

  it('reads a valid payload', () => {
    const hash = hashOf({
      t: 'Fuego',
      a: 'Intoxicados',
      u: 'https://www.cifraclub.com.br/intoxicados/fuego/',
      x: 'Tom: D\n\n[Intro] D  A',
    });
    expect(readHashPayload(hash)).toEqual({
      raw: 'Tom: D\n\n[Intro] D  A',
      title: 'Fuego',
      artist: 'Intoxicados',
      url: 'https://www.cifraclub.com.br/intoxicados/fuego/',
    });
  });

  it('omits optional fields that are missing or empty', () => {
    expect(readHashPayload(hashOf({ t: '  ', x: 'D  A' }))).toEqual({ raw: 'D  A' });
  });

  it('drops a URL that is not a Cifra Club link', () => {
    const out = readHashPayload(hashOf({ x: 'D  A', u: 'javascript:alert(1)' }));
    expect(out).toEqual({ raw: 'D  A' });
  });

  it('returns null for invalid JSON', () => {
    expect(readHashPayload('#cifra=' + encodeURIComponent('{no json'))).toBeNull();
    expect(readHashPayload('#cifra=%E0%A4%A')).toBeNull();
  });

  it('returns null when the text is missing or empty', () => {
    expect(readHashPayload(hashOf({ t: 'Fuego' }))).toBeNull();
    expect(readHashPayload(hashOf({ x: '   ' }))).toBeNull();
    expect(readHashPayload(hashOf(['D']))).toBeNull();
  });

  it('returns null when there is no cifra hash', () => {
    expect(readHashPayload('')).toBeNull();
    expect(readHashPayload('#otra=cosa')).toBeNull();
    expect(readHashPayload('#')).toBeNull();
  });
});

describe('bookmarkletHref', () => {
  const appUrl = 'https://example.github.io/AprenderGuitarra/';

  it('is a javascript: URL', () => {
    expect(bookmarkletHref(appUrl).startsWith('javascript:')).toBe(true);
  });

  it('decodes to code that compiles', () => {
    const href = bookmarkletHref(appUrl);
    const code = decodeURIComponent(href.slice('javascript:'.length));
    expect(() => new Function(code)).not.toThrow();
  });

  it('opens the app URL with the cifra hash', () => {
    const code = decodeURIComponent(bookmarkletHref(appUrl).slice('javascript:'.length));
    expect(code).toContain(JSON.stringify(appUrl));
    expect(code).toContain("'#cifra='");
  });
});
