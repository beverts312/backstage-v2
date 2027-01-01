import {
  mockCredentials,
  mockServices,
  TestDatabases,
} from '@backstage/backend-test-utils';
import { InputError } from '@backstage/errors';
import { MediaImportJob } from '@beverts312/backstage-plugin-media-common';
import { RAW, start } from '../__testUtils__/start';
import { ImportJobs } from './ImportJobs';
import { ImportJobStore } from './ImportJobStore';

jest.setTimeout(60_000);

const URL = '/api/media/import-jobs';
const JANE = 'user:default/jane';
const common = {
  ...{ bucket: RAW, details: { tags: ['drone'] }, sharing: { owner: JANE } },
};

async function until<T>(
  get: () => Promise<T>,
  isDone: (value: T) => boolean,
): Promise<T> {
  for (let i = 0; i < 200; i++) {
    const value = await get();
    if (isDone(value)) {
      return value;
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error('It took too long');
}
const isOver = (job?: MediaImportJob) => job!.state !== 'running';

describe('/import-jobs', () => {
  it('imports each file with its own title, and goes on after a failure', async () => {
    const { agent, put, read, audit } = await start();
    await put('raw', 'a.mp4');
    await put('raw', 'b.mp4');
    const { status, body: job } = await agent.post(URL).send({
      ...common,
      files: [
        { path: 'a.mp4', title: 'First', relatedTo: ['place:default/home'] },
        { path: 'gone.mp4', title: 'Gone' },
        { path: 'b.mp4', title: 'Second', capturedAt: '2026-12-29' },
      ],
      relatedTo: ['user:default/jane'],
    });
    expect(status).toBe(201);
    expect(job).toMatchObject({
      ...{ bucket: RAW, total: 3, startedBy: 'user:default/mock' },
    });
    const done = await until(
      async () => (await agent.get(`${URL}/${job.id}`)).body,
      isOver,
    );
    expect(done).toMatchObject({ state: 'done', imported: 2, failed: 1 });
    expect((await agent.get(URL)).body).toEqual({ jobs: [done] });
    const files = async (query: object) =>
      (await agent.get(`${URL}/${job.id}/files`).query(query)).body;
    expect(await files({})).toEqual({
      files: [
        {
          ...{ path: 'a.mp4', state: 'imported' },
          entityRef: 'mediaasset:default/first',
        },
        {
          ...{ path: 'gone.mp4', state: 'failed' },
          message: 'The file is not there any more',
        },
        {
          ...{ path: 'b.mp4', state: 'imported' },
          entityRef: 'mediaasset:default/second',
        },
      ],
    });
    const first = await files({ limit: 1, state: 'imported' });
    expect(first).toMatchObject({ files: [{ path: 'a.mp4' }], nextAfter: 0 });
    expect(
      await files({ limit: 1, state: 'imported', after: first.nextAfter }),
    ).toEqual({ files: [expect.objectContaining({ path: 'b.mp4' })] });
    const { spec } = await read('assets/first/asset.yaml');
    expect(spec.relatedTo).toEqual(['place:default/home', JANE]);
    await until(
      async () => audit.length,
      length => length === 4,
    );
    expect(audit).toContainEqual(
      expect.objectContaining({
        ...{ id: 'asset-import', path: 'a.mp4', user: 'user:default/mock' },
        ...{ job: job.id, asset: 'mediaasset:default/first' },
      }),
    );
  });

  it('takes a large request', async () => {
    const { agent } = await start();
    const files = Array.from({ length: 2000 }, (_, i) => ({
      path: `${'long folder/'.repeat(10)}${i}.mp4`,
    }));
    const { status, body } = await agent.post(URL).send({ ...common, files });
    expect(status).toBe(201);
    expect(body.total).toBe(2000);
    const { status: stopped } = await agent.post(`${URL}/${body.id}/stop`);
    expect(stopped).toBe(200);
    await until(
      async () => (await agent.get(`${URL}/${body.id}`)).body,
      isOver,
    );
  });

  it.each([
    [{ files: [] }, 400, /at least one file/],
    [{ files: [{ path: '../a.mp4' }] }, 400, /files in the bucket/],
    [{ files: [{ path: 'a.mp4' }, { path: 'a.mp4' }] }, 400, /only once/],
    [{ details: { title: 'x', tags: [] } }, 400, /title/],
    [{ sharing: { owner: 'user:default/nobody' } }, 400, /Nobody could manage/],
    [{ workflows: ['proxy'] }, 400, /^workflows/],
    [{ bucket: 'resource:default/none' }, 404, /no such bucket/],
    [
      {
        bucket: 'resource:default/site',
        sharing: { owner: JANE, access: { readers: [JANE] } },
      },
      400,
      /is public/,
    ],
  ])('refuses %j', async (body, status, message) => {
    const { agent } = await start();
    const response = await agent
      .post(URL)
      .send({ ...common, files: [{ path: 'a.mp4' }], ...body });
    expect(response.status).toBe(status);
    expect(response.body.error.message).toMatch(message);
    expect((await agent.get(URL)).body).toEqual({ jobs: [] });
  });

  it('is only for those who may import, who see only their own', async () => {
    const { agent } = await start();
    const { body: job } = await agent
      .post(URL)
      .send({ ...common, files: [{ path: 'a.mp4' }] });
    const kim = mockCredentials.user.header('user:default/kim');
    for (const path of ['', '/files']) {
      const url = `${URL}/${job.id}${path}`;
      expect((await agent.get(url)).status).toBe(200);
      expect((await agent.get(url).set('Authorization', kim)).status).toBe(404);
    }
    const stop = agent.post(`${URL}/${job.id}/stop`);
    expect((await stop.set('Authorization', kim)).status).toBe(404);
    expect((await agent.get(URL).set('Authorization', kim)).body).toEqual({
      jobs: [],
    });
    expect((await agent.get(`${URL}/x`)).status).toBe(404);

    const denied = await start({ denied: 'media.asset.import' });
    expect((await denied.agent.get(URL)).status).toBe(403);
    expect(
      (await denied.agent.post(URL).send({ ...common, files: [] })).status,
    ).toBe(403);
  });
});

describe('ImportJobs', () => {
  const databases = TestDatabases.create({ ids: ['SQLITE_3'] });
  const request = {
    ...common,
    files: ['1.mp4', '2.mp4', '3.mp4'].map(path => ({ path })),
    workflows: ['proxy'],
  };

  async function create(library: string[] = []) {
    const knex = await databases.init('SQLITE_3');
    const jobs = await ImportJobStore.create(
      mockServices.database.mock({ getClient: async () => knex }),
    );
    const importFile = jest.fn(async ({ path }: { path: string }) => ({
      ...{ entityRef: `mediaasset:default/${path}`, source: 'x' },
    }));
    const getLibrary = jest.fn(async () => new Set(library));
    const importJobs = new ImportJobs({
      auditor: mockServices.auditor.mock({
        createEvent: async () => ({
          ...{ success: async () => {}, fail: async () => {} },
        }),
      }),
      importer: { import: importFile as any },
      ...{ getLibrary, jobs, logger: mockServices.logger.mock() },
    });
    const end = (id: string) =>
      until(async () => (await jobs.get(id))!, isOver);
    const paths = () => importFile.mock.calls.map(([{ path }]) => path);
    return { knex, jobs, importFile, importJobs, getLibrary, end, paths };
  }

  it('answers before the files are there, and stops after the current one', async () => {
    const { importFile, importJobs, jobs, end, paths } = await create();
    let finish = () => {};
    importFile.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finish = () => resolve({ entityRef: 'mediaasset:x/a', source: 'x' });
        }),
    );
    const job = (await importJobs.start(request, JANE))!;
    expect(job).toMatchObject({ state: 'running', imported: 0 });
    await until(
      async () => paths().length,
      length => length > 0,
    );
    // Not one that another import has.
    expect(await importJobs.start(request, JANE)).toBeUndefined();
    await jobs.stop(job.id);
    finish();
    expect(await end(job.id)).toMatchObject({ state: 'stopped', imported: 1 });
    expect(paths()).toEqual(['1.mp4']);
    expect(importFile).toHaveBeenCalledWith(expect.anything(), JANE, ['proxy']);
  });

  it('goes on where another backend stopped, without importing a file twice', async () => {
    const { knex, importJobs, jobs, end, paths } = await create([
      ...['1.mp4', '2.mp4'],
    ]);
    const { id } = (await jobs.start(request, JANE))!;
    await jobs.saveResult(id, 0, { entityRef: 'mediaasset:default/a' });
    await importJobs.maintain();
    expect(paths()).toEqual([]);

    await knex('media_import_jobs').update({ heartbeat_at: new Date(0) });
    await importJobs.maintain();
    expect(await end(id)).toMatchObject({ state: 'done', imported: 3 });
    expect(paths()).toEqual(['3.mp4']);
  });

  it('tries again later if it can not find out what is imported', async () => {
    const { knex, importJobs, jobs, getLibrary, end, paths } = await create();
    getLibrary.mockRejectedValueOnce(new Error('Down'));
    const { id } = (await jobs.start(request, JANE))!;
    for (const calls of [1, 2]) {
      await knex('media_import_jobs').update({ heartbeat_at: new Date(0) });
      await importJobs.maintain();
      await until(
        async () => getLibrary.mock.calls.length,
        length => length === calls,
      );
    }
    expect(await end(id)).toMatchObject({ state: 'done', imported: 3 });
    expect(paths()).toHaveLength(3);
  });

  it('only shows errors that are for users', async () => {
    const { importFile, importJobs, jobs, end } = await create();
    importFile.mockRejectedValueOnce(new Error('secret'));
    importFile.mockRejectedValueOnce(new InputError('Not a video'));
    const { id } = (await importJobs.start(request, JANE))!;
    expect(await end(id)).toMatchObject({ imported: 1, failed: 2 });
    expect(
      (await jobs.listFiles(id, { limit: 2 })).map(({ message }) => message),
    ).toEqual(['Something went wrong. Try it again.', 'Not a video']);
  });
});
