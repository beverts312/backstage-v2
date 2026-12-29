import { ConfigReader } from '@backstage/config';
import { readGithubRepoConfig } from './config';

const read = (data: object, defaultPath?: string) =>
  readGithubRepoConfig(new ConfigReader(data as any), 'my.repo', defaultPath);

it('reads a repo', () => {
  expect(read({ url: 'https://github.com/me/catalog.git/' }, 'media')).toEqual({
    url: 'https://github.com/me/catalog',
    owner: 'me',
    name: 'catalog',
    branch: 'main',
    path: 'media',
  });
  expect(
    read({ url: 'https://ghe.example/a/b.c', branch: 'x/y', path: '/a/b/' }),
  ).toMatchObject({ name: 'b.c', branch: 'x/y', path: 'a/b' });
});

it.each([
  [{ url: 'https://github.com/me' }, /my\.repo\.url: must be a repo/],
  [{ url: 'https://x@github.com/me/b' }, /my\.repo\.url: must be a repo/],
  [{ url: 'https://github.com/me/b', path: '../x' }, /my\.repo\.path/],
  [{ url: 'https://github.com/me/b', path: '/' }, /my\.repo\.path/],
  [{ url: 'https://github.com/me/b' }, /path/],
])('refuses %j', (data, message) => {
  expect(() => read(data)).toThrow(message);
});
