import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { Knex } from 'knex';
import { MIGRATIONS_DIRECTORY, RingStore } from './RingStore';

jest.setTimeout(60_000);

const TABLES = [
  'ring_link',
  'ring_unclaimed_links',
  'ring_webhooks',
  'ring_detections',
];
const DAY_MS = 24 * 3600_000;
const ago = (ms: number) => new Date(Date.now() - ms);

describe('RingStore', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  const createStore = (knex: Knex) =>
    RingStore.create(
      mockServices.database.mock({ getClient: async () => knex }),
    );

  describe.each(databases.eachSupportedId())('%p', databaseId => {
    let knex: Knex;
    let store: RingStore;
    beforeEach(async () => {
      knex = await databases.init(databaseId);
      store = await createStore(knex);
    });

    it('migrates down cleanly', async () => {
      await knex.migrate.rollback({ directory: MIGRATIONS_DIRECTORY }, true);
      for (const table of TABLES) {
        expect(await knex.schema.hasTable(table)).toBe(false);
      }
    });

    it('keeps the link, with one update at a time', async () => {
      expect(await store.read()).toBeUndefined();
      const other = await createStore(knex);
      const seen: Array<string | undefined> = [];
      const append = (text: string) => async (stored: string | undefined) => {
        seen.push(stored);
        await new Promise(done => setTimeout(done, 20));
        return `${stored ?? ''}${text}`;
      };
      await Promise.all([
        store.update(append('a')),
        other.update(append('a')),
        store.update(append('a')),
      ]);
      expect(seen).toEqual([undefined, 'a', 'aa']);

      await expect(
        store.update(async () => {
          throw new Error('no');
        }),
      ).rejects.toThrow('no');
      expect(await other.read()).toBe('aaa');
      await store.update(async () => undefined);
      expect(await store.read()).toBeUndefined();
    });

    it('keeps the last unclaimed tokens of each account', async () => {
      await store.addUnclaimed({ accountId: 'a', sealed: '1' });
      await store.addUnclaimed({ accountId: 'a', sealed: '2' });
      await store.addUnclaimed({ accountId: 'b', sealed: '3' });
      expect(await store.listUnclaimed()).toHaveLength(2);
      await store.deleteUnclaimed({ accountId: 'b', before: ago(1000) });
      await store.deleteUnclaimed({ accountId: 'a' });
      expect(await store.listUnclaimed()).toEqual([
        { accountId: 'b', sealed: '3' },
      ]);
      await store.deleteUnclaimed();
      expect(await store.listUnclaimed()).toEqual([]);
    });

    it('knows a webhook again, and what was seen', async () => {
      const motion = {
        type: 'motion',
        deviceId: 'd',
        at: '2026-12-30T10:00:00.123Z',
        detection: 'person',
      } as const;
      const added = await Promise.all([
        store.addWebhook('1', motion),
        store.addWebhook('1', motion),
      ]);
      expect(added.sort()).toEqual([false, true]);
      expect(await store.addWebhook('2', motion)).toBe(true);
      expect(
        await store.addWebhook('3', { ...motion, detection: 'other' }),
      ).toBe(true);
      expect(
        await store.addWebhook('4', { type: 'ding', deviceId: 'd', at: '' }),
      ).toBe(true);
      const rows = await knex('ring_detections').orderBy('detection');
      expect(
        rows.map(({ at, ...row }) => ({ ...row, at: new Date(at) })),
      ).toEqual([
        { device_id: 'd', detection: 'other', at: new Date(motion.at) },
        { device_id: 'd', detection: 'person', at: new Date(motion.at) },
      ]);
      const at = new Date(motion.at);
      const list = (deviceIds: string[], from = at, to = at) =>
        store.listDetections({ deviceIds, from, to });
      expect(await list(['d', 'e'])).toEqual(
        expect.arrayContaining([
          { deviceId: 'd', at, detection: 'person' },
          { deviceId: 'd', at, detection: 'other' },
        ]),
      );
      expect(await list(['e'])).toEqual([]);
      const later = new Date(at.getTime() + 1);
      expect(await list(['d'], later, later)).toEqual([]);
    });

    it('deletes what is old', async () => {
      await store.addUnclaimed({ accountId: 'new', sealed: '1' });
      await store.addUnclaimed({ accountId: 'old', sealed: '1' });
      await knex('ring_unclaimed_links')
        .where({ account_id: 'old' })
        .update({ received_at: ago(601_000) });
      // Also before they are deleted.
      expect(await store.listUnclaimed()).toHaveLength(1);
      await knex('ring_webhooks').insert([
        { request_id: 'new', received_at: ago(6 * DAY_MS) },
        { request_id: 'old', received_at: ago(8 * DAY_MS) },
      ]);
      await knex('ring_detections').insert([
        { device_id: 'new', at: ago(179 * DAY_MS), detection: 'other' },
        { device_id: 'old', at: ago(181 * DAY_MS), detection: 'other' },
      ]);
      await store.deleteOld();
      for (const [table, column] of [
        ['ring_unclaimed_links', 'account_id'],
        ['ring_webhooks', 'request_id'],
        ['ring_detections', 'device_id'],
      ]) {
        expect(await knex(table).pluck(column)).toEqual(['new']);
      }
    });
  });
});
