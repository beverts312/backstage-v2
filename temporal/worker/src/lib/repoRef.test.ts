import { getEntityRepo } from './repoRef';

const entity = (kind: string, annotations?: Record<string, string>) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name: 'x', annotations },
});

describe('getEntityRepo', () => {
  it.each(['Component', 'Resource'])('uses the slug of a %s', kind => {
    expect(
      getEntityRepo(
        entity(kind, {
          'github.com/project-slug': 'acme/shop.js',
          'backstage.io/source-location': 'url:https://github.com/acme/other',
        }),
      ),
    ).toEqual({ owner: 'acme', name: 'shop.js' });
  });

  it('falls back to the source location', () => {
    expect(
      getEntityRepo(
        entity('Component', {
          'backstage.io/source-location':
            'url:https://github.com/acme/shop/tree/main/packages/a/',
        }),
      ),
    ).toEqual({ owner: 'acme', name: 'shop' });
  });

  it.each([
    'url:https://github.com.evil.example/acme/shop',
    'url:https://gitlab.com/acme/shop',
    'url:https://github.com/acme',
    'dir:/tmp/acme/shop',
  ])('rejects the source location %s', location => {
    expect(() =>
      getEntityRepo(
        entity('Component', { 'backstage.io/source-location': location }),
      ),
    ).toThrow(/has no GitHub repo/);
  });

  it.each(['acme', 'acme/..', '--upload-pack=x/y', 'acme/shop/more', 'a b/c'])(
    'rejects the slug %s',
    slug => {
      expect(() =>
        getEntityRepo(entity('Component', { 'github.com/project-slug': slug })),
      ).toThrow(/invalid/);
    },
  );

  it('fails without annotations', () => {
    expect(() => getEntityRepo(entity('Component'))).toThrow(
      /has no GitHub repo/,
    );
  });
});
