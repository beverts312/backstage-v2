const MAX_SLUG_BASE_LENGTH = 100;

/**
 * Derives a URL slug from a term name: ASCII letters and digits separated by
 * single hyphens, with accents removed. Returns `term` if nothing is left,
 * for example for a name in a non-Latin script.
 */
export function slugify(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_SLUG_BASE_LENGTH)
    .replace(/^-+|-+$/g, '');
  return slug || 'term';
}
