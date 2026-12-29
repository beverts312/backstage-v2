import { ConfigReader } from '@backstage/config';
import { readIngestConfigs } from './config';

const valid = {
  id: 'nas',
  store: 'nas',
  layout: 'folder',
  defaults: { owner: 'Studio' },
};
const read = (...ingest: object[]) =>
  readIngestConfigs(new ConfigReader({ media: { ingest } }), ['nas']);

describe('readIngestConfigs', () => {
  it('reads scans, with defaults', () => {
    expect(readIngestConfigs(new ConfigReader({}), [])).toEqual([]);
    expect(
      read(valid, {
        ...valid,
        id: 'other',
        path: '/projects/2026/',
        layout: 'flat',
        defaults: {
          owner: 'user:jane',
          system: 'film',
          access: { readers: ['group:family'] },
        },
        schedule: { frequency: { hours: 1 }, timeout: { minutes: 1 } },
      }),
    ).toEqual([
      {
        id: 'nas',
        store: 'nas',
        path: '',
        layout: 'folder',
        defaults: { owner: 'group:default/studio' },
        schedule: { frequency: { minutes: 30 }, timeout: { minutes: 10 } },
      },
      {
        id: 'other',
        store: 'nas',
        path: 'projects/2026',
        layout: 'flat',
        defaults: {
          owner: 'user:default/jane',
          system: 'system:default/film',
          access: { readers: ['group:default/family'] },
        },
        schedule: { frequency: { hours: 1 }, timeout: { minutes: 1 } },
      },
    ]);
  });

  it.each([
    [{ id: 'My NAS' }, "ingest[0].id: 'My NAS' must have only"],
    [{ store: 'other' }, "'other' is not in media.stores"],
    [{ path: 'a/../b' }, "'a/../b' has an empty, '.' or '..' part"],
    [{ layout: 'tree' }, "'tree' is not one of folder, flat"],
    [{ defaults: {} }, 'ingest[0].defaults: owner: '],
    [
      { defaults: { owner: 'a', acess: {} } },
      "'acess' is not one of owner, system, access",
    ],
    [
      { defaults: { owner: 'a', access: { readers: [] } } },
      'defaults: access.readers: Must not be empty',
    ],
  ])('refuses %j', (change, message) => {
    expect(() => read({ ...valid, ...change })).toThrow(message);
  });

  it('refuses the same id twice', () => {
    expect(() => read(valid, valid)).toThrow("'nas' is there twice");
  });
});
