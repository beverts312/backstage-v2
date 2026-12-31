import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { PositionStore } from './PositionStore';

jest.setTimeout(60_000);

const DAY = 24 * 60 * 60 * 1000;
const DENVER = {
  latitude: 39.7392358,
  longitude: -104.990251,
  precision: 'city',
} as const;

describe('PositionStore', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });
  afterEach(() => jest.restoreAllMocks());

  it.each(databases.eachSupportedId())(
    'keeps positions for less than 30 days, without the address, %p',
    async databaseId => {
      const knex = await databases.init(databaseId);
      const store = await PositionStore.create(
        mockServices.database.mock({ getClient: async () => knex }),
      );
      const now = Date.now();
      const clock = jest.spyOn(Date, 'now').mockReturnValue(now);

      await store.set('Denver', { ...DENVER, latitude: 1 });
      await store.set('Denver', DENVER);
      await store.set('Nowhere', undefined);
      const addresses = [
        'Denver',
        'Nowhere',
        'Unknown',
        // More than fit in one query of SQLite.
        ...Array.from({ length: 1200 }, (_, i) => `x${i}`),
      ];
      expect([...(await store.get(addresses))].sort()).toEqual([
        ['Denver', DENVER],
        ['Nowhere', undefined],
      ]);
      const rows = await knex('positions');
      expect(rows).toHaveLength(2);
      expect(JSON.stringify(rows)).not.toMatch(/Denver|Nowhere/);

      clock.mockReturnValue(now + 27 * DAY);
      await store.deleteOld();
      expect((await store.get(addresses)).size).toBe(2);

      // Not used either, if they haven't been deleted yet.
      clock.mockReturnValue(now + 29 * DAY);
      expect((await store.get(addresses)).size).toBe(0);
      expect(await knex('positions')).toHaveLength(2);
      await store.deleteOld();
      expect(await knex('positions')).toHaveLength(0);
    },
  );
});
