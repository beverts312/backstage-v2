import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { ImportJobStore } from './ImportJobStore';

jest.setTimeout(60_000);

const JANE = 'user:default/jane';
const request = (...paths: string[]) => ({
  bucket: 'resource:default/raw',
  files: paths.map(path => ({ path, title: path.toUpperCase() })),
  details: { tags: ['drone'] },
  sharing: { owner: JANE },
  workflows: ['proxy'],
});

describe('ImportJobStore', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  it.each(databases.eachSupportedId())(
    'keeps imports and what became of their files, %p',
    async databaseId => {
      const knex = await databases.init(databaseId);
      const jobs = await ImportJobStore.create(
        mockServices.database.mock({ getClient: async () => knex }),
      );
      const many = Array.from({ length: 250 }, (_, i) => `${i}.mp4`);
      const { id } = (await jobs.start(request(...many), JANE))!;
      expect(await jobs.get(id)).toMatchObject({
        ...{ state: 'running', total: 250, imported: 0, failed: 0 },
      });
      expect(await jobs.getOptions(id)).toEqual({
        ...{ details: { tags: ['drone'] }, sharing: { owner: JANE } },
        workflows: ['proxy'],
      });

      // Another import leaves out what this one still has.
      expect(await jobs.start(request('3.mp4'), JANE)).toBeUndefined();
      const other = (await jobs.start(request('3.mp4', 'x.mp4'), JANE))!;
      expect(other.total).toBe(1);
      expect(await jobs.next(other.id)).toEqual({
        ...{ path: 'x.mp4', title: 'X.MP4', position: 1 },
      });

      expect(await jobs.next(id)).toMatchObject({ path: '0.mp4' });
      await jobs.saveResult(id, 0, { entityRef: 'mediaasset:default/a' });
      await jobs.saveResult(id, 1, { message: 'No space' });
      expect(await jobs.next(id)).toMatchObject({ path: '2.mp4' });
      expect(await jobs.get(id)).toMatchObject({ imported: 1, failed: 1 });
      expect(await jobs.listFiles(id, { limit: 2 })).toEqual([
        {
          ...{ position: 0, path: '0.mp4', state: 'imported' },
          entityRef: 'mediaasset:default/a',
        },
        { position: 1, path: '1.mp4', state: 'failed', message: 'No space' },
      ]);
      expect(
        await jobs.listFiles(id, { limit: 1, after: 1, state: 'pending' }),
      ).toEqual([{ position: 2, path: '2.mp4', state: 'pending' }]);

      const later = new Date(Date.now() + 1000);
      expect(await jobs.claimStale(new Date(0))).toEqual([]);
      expect(await jobs.claimStale(later)).toHaveLength(2);

      await jobs.stop(id);
      expect(await jobs.get(id)).toMatchObject({
        ...{ state: 'running', isStopping: true },
      });
      expect(await jobs.next(id)).toBeUndefined();
      const stopped = await jobs.get(id);
      expect(stopped).toMatchObject({
        ...{ state: 'stopped', finishedAt: expect.any(String) },
      });
      expect(stopped).not.toHaveProperty('isStopping');
      // What it left can be imported again.
      expect((await jobs.start(request('3.mp4'), JANE))?.total).toBe(1);

      await jobs.saveResult(other.id, 1, {});
      expect(await jobs.next(other.id)).toBeUndefined();
      expect((await jobs.get(other.id))?.state).toBe('done');
      expect(await jobs.list('user:default/kim', 9)).toEqual([]);
      expect(await jobs.list(JANE, 9)).toHaveLength(3);
      await jobs.prune(later);
      expect(await jobs.list(JANE, 9)).toMatchObject([{ state: 'running' }]);
    },
  );
});
