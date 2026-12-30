import { ConfigReader } from '@backstage/config';
import { createFilesystems } from './filesystems';

const create = (mounts?: object) =>
  createFilesystems(
    new ConfigReader(mounts ? { storage: { mounts: mounts as any } } : {}),
  );
const entity = 'component:default/backstage';

describe('createFilesystems', () => {
  it('only opens a path of this Backstage that is in the config', () => {
    const { hasFilesystems, openFilesystem } = create({
      entity: 'Component:Backstage',
      paths: [{ path: '/media' }],
    });
    expect(hasFilesystems).toBe(true);
    const folder = openFilesystem([{ by: entity, path: '/media' }]);
    expect(folder).toBeDefined();
    expect(openFilesystem([{ by: entity, path: '/media' }])).toBe(folder);
    for (const mounts of [
      [],
      [{ by: 'component:default/other', path: '/media' }],
      [{ by: entity, path: '/media/films' }],
      [{ by: entity, path: '/' }],
    ]) {
      expect(openFilesystem(mounts)).toBeUndefined();
    }
  });

  it('opens nothing without config', () => {
    const { hasFilesystems, openFilesystem } = create();
    expect(hasFilesystems).toBe(false);
    expect(openFilesystem([{ by: entity, path: '/media' }])).toBeUndefined();
  });

  it.each([
    [{ entity: 'backstage', paths: [] }, 'mounts.entity'],
    [{ entity, paths: [{ path: 'media' }] }, 'paths[0].path'],
    [{ entity, paths: [{ path: '/' }] }, 'paths[0].path'],
    [{ entity, paths: [{ path: '/a', folder: '/a/..' }] }, 'paths[0].folder'],
    [{ entity, paths: [{ path: '/a' }, { path: '/a/' }] }, 'there twice'],
  ])('refuses %j', (mounts, message) => {
    expect(() => create(mounts)).toThrow(message);
  });
});
