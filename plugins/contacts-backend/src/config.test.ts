import { ConfigReader } from '@backstage/config';
import { readPeopleBucket, readPeopleRepo } from './config';

const read = (catalogRepo?: object) =>
  readPeopleRepo(new ConfigReader({ people: { catalogRepo } } as any));

describe('readPeopleRepo', () => {
  it('reads a repo, with defaults', () => {
    expect(read()).toBeUndefined();
    expect(read({ url: 'https://github.com/me/catalog.git/' })).toEqual({
      url: 'https://github.com/me/catalog',
      owner: 'me',
      name: 'catalog',
      branch: 'main',
      path: 'people',
    });
    expect(
      read({ url: 'https://github.com/me/c', branch: 'x', path: '/a/b/' }),
    ).toMatchObject({ branch: 'x', path: 'a/b' });
  });

  it.each(['https://github.com/me', 'me/catalog', 'https://a@b.c/me/catalog'])(
    'refuses the URL %s',
    url => expect(() => read({ url })).toThrow('people.catalogRepo.url'),
  );

  it.each(['', '/', '../x', 'a//b'])('refuses the folder "%s"', path =>
    expect(() => read({ url: 'https://github.com/me/c', path })).toThrow(
      /people\.catalogRepo/,
    ),
  );
});

describe('readPeopleBucket', () => {
  const readBucket = (
    catalogBucket?: object,
    people: object = {},
    bucket = {},
  ) =>
    readPeopleBucket(
      new ConfigReader({
        gcs: { buckets: [{ name: 'acme', ...bucket }] },
        people: { ...people, catalogBucket },
      } as any),
    );

  it('reads a bucket, with a default folder', () => {
    expect(readBucket()).toBeUndefined();
    expect(readBucket({ name: 'acme' })).toEqual({
      name: 'acme',
      path: 'people',
    });
    expect(readBucket({ name: 'acme', path: '/a/b/' })?.path).toBe('a/b');
  });

  it('can replace a repo that is configured elsewhere', () => {
    const catalogRepo = { url: 'https://github.com/me/c' };
    expect(() => readBucket({ name: 'acme' }, { catalogRepo })).toThrow(
      /catalogBucket.*catalogRepo/,
    );
    const config = ConfigReader.fromConfigs([
      { context: 'a', data: { people: { catalogRepo } } },
      {
        context: 'b',
        data: {
          gcs: { buckets: [{ name: 'acme' }] },
          people: { catalogRepo: null, catalogBucket: { name: 'acme' } },
        },
      },
    ]);
    expect(readPeopleRepo(config)).toBeUndefined();
    expect(readPeopleBucket(config)?.name).toBe('acme');
  });

  it('refuses other buckets, and those that others can read', () => {
    expect(() => readBucket({ name: 'nope' })).toThrow(/not in gcs\.buckets/);
    for (const http of ['authenticated', 'public']) {
      expect(() => readBucket({ name: 'acme' }, {}, { http })).toThrow(
        /read the files/,
      );
    }
  });

  it.each(['', '/', '../x', 'a//b', 'a\\b'])('refuses the folder "%s"', path =>
    expect(() => readBucket({ name: 'acme', path })).toThrow(
      /people\.catalogBucket/,
    ),
  );
});
