import { pageContentSchema } from '@beverts312/backstage-plugin-pages-common';
import { seedPages, toContent } from './pagesData';

describe('seedPages', () => {
  it('has valid content for every page', () => {
    for (const page of seedPages) {
      expect(pageContentSchema.safeParse(toContent(page.blocks)).success).toBe(
        true,
      );
    }
  });

  it('has unique keys, and parents that come first', () => {
    const keys = seedPages.map(page => page.key);
    expect(new Set(keys).size).toBe(keys.length);
    const parentsBefore = seedPages
      .filter(page => page.parent)
      .map(page => keys.indexOf(page.parent!) < keys.indexOf(page.key));
    expect(parentsBefore.every(Boolean)).toBe(true);
    expect(parentsBefore.length).toBeGreaterThan(0);
  });

  it('shares each restricted page with someone', () => {
    for (const page of seedPages.filter(p => p.visibility === 'restricted')) {
      expect(page.viewers?.length).toBeGreaterThan(0);
    }
  });

  it('covers drafts, entity pages and subpages', () => {
    expect(seedPages.some(p => !p.published)).toBe(true);
    expect(seedPages.some(p => p.entityRef)).toBe(true);
    expect(seedPages.some(p => p.parent)).toBe(true);
  });
});
