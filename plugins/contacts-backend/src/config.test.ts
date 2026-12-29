import { ConfigReader } from '@backstage/config';
import { readContactsRepo } from './config';

const read = (catalogRepo?: object) =>
  readContactsRepo(new ConfigReader({ contacts: { catalogRepo } } as any));

describe('readContactsRepo', () => {
  it('reads a repo, with defaults', () => {
    expect(read()).toBeUndefined();
    expect(read({ url: 'https://github.com/me/catalog.git/' })).toEqual({
      url: 'https://github.com/me/catalog',
      owner: 'me',
      name: 'catalog',
      branch: 'main',
      path: 'contacts',
    });
    expect(
      read({ url: 'https://github.com/me/c', branch: 'x', path: '/a/b/' }),
    ).toMatchObject({ branch: 'x', path: 'a/b' });
  });

  it.each(['https://github.com/me', 'me/catalog', 'https://a@b.c/me/catalog'])(
    'refuses the URL %s',
    url => expect(() => read({ url })).toThrow('contacts.catalogRepo.url'),
  );

  it.each(['', '/', '../x', 'a//b'])('refuses the folder "%s"', path =>
    expect(() => read({ url: 'https://github.com/me/c', path })).toThrow(
      /contacts\.catalogRepo/,
    ),
  );
});
