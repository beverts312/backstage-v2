import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { LayoutStore, MIGRATIONS_DIRECTORY } from './LayoutStore';

jest.setTimeout(60_000);

const HALL = 'place:default/hall';
const OFFICE = 'place:default/office';
const LAMP = { ref: 'resource:default/lamp', position: { x: 1.25, y: 2 } };

describe('LayoutStore', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  it.each(databases.eachSupportedId())(
    'saves all changes or none, and finds conflicts, %p',
    async databaseId => {
      const knex = await databases.init(databaseId);
      const store = await LayoutStore.create(
        mockServices.database.mock({ getClient: async () => knex }),
      );
      const save = (placeRef: string, version: number, height: number) => ({
        placeRef,
        version,
        layout: { height, items: [LAMP] },
      });
      const heights = async () =>
        Object.fromEntries(
          (await store.get([HALL, OFFICE])).map(
            ({ placeRef, version, layout }) => [
              placeRef,
              [version, layout.height],
            ],
          ),
        );

      await store.save([save(OFFICE, 0, 1), save(HALL, 0, 1)], 'user:a');
      expect(await heights()).toEqual({ [OFFICE]: [1, 1], [HALL]: [1, 1] });

      // For places with and without a layout, and in either order.
      for (const version of [0, 7]) {
        await expect(
          store.save([save(OFFICE, version, 2), save(HALL, 1, 2)], 'user:a'),
        ).rejects.toMatchObject({ name: 'ConflictError' });
      }
      expect(await heights()).toEqual({ [OFFICE]: [1, 1], [HALL]: [1, 1] });

      const both = await Promise.allSettled([
        store.save([save(OFFICE, 1, 3), save(HALL, 1, 3)], 'user:a'),
        store.save([save(HALL, 1, 4), save(OFFICE, 1, 4)], 'user:b'),
      ]);
      expect(both.map(({ status }) => status).sort()).toEqual([
        'fulfilled',
        'rejected',
      ]);
      const won = both[0].status === 'fulfilled' ? 3 : 4;
      expect(await heights()).toEqual({ [OFFICE]: [2, won], [HALL]: [2, won] });

      await store.removeItem(LAMP.ref, HALL, 'user:a');
      const [hall, office] = (await store.get([HALL, OFFICE])).sort((a, b) =>
        a.placeRef.localeCompare(b.placeRef),
      );
      expect(hall).toMatchObject({ version: 2, layout: { items: [LAMP] } });
      expect(office).toEqual({
        placeRef: OFFICE,
        version: 3,
        layout: { height: won, items: [] },
      });
      await knex.migrate.rollback({ directory: MIGRATIONS_DIRECTORY }, true);
      expect(await knex.schema.hasTable('place_layouts')).toBe(false);
    },
  );
});
