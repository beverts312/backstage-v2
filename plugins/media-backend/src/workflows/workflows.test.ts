import {
  coreServices,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { actionsRegistryServiceMock } from '@backstage/backend-test-utils/alpha';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { eventsServiceRef } from '@backstage/plugin-events-node';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { createInMemoryGcsService } from '@beverts312/backstage-plugin-gcs-node';
import {
  createMediaStoresService,
  mediaStoresServiceRef,
} from '@beverts312/backstage-plugin-media-node';
import { createInMemoryS3Service } from '@beverts312/backstage-plugin-s3-node';
import { createInMemoryStorageService } from '@beverts312/backstage-plugin-storage-node';
import { temporalClientServiceRef } from '@beverts312/backstage-plugin-temporal-node';
import request from 'supertest';
import { parse, stringify } from 'yaml';
import mediaPlugin from '../index';
import { PendingRunStore } from './PendingRunStore';
import { RunStore } from './RunStore';

const LIBRARY = 'resource:default/library';
const RAW = 'resource:default/raw';
const YAML = `# By hand.
apiVersion: media.beverts312.io/v1alpha1
kind: MediaAsset
metadata:
  name: beach
spec:
  type: video
  owner: user:default/jane # for now
  files:
    - role: original
      store: ${RAW}
      path: beach.mov
      mimeType: video/quicktime
`;

const bucket = (name: string, spec: object = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name,
    annotations: { 'backstage.io/managed-by-location': 'file:/buckets/a.yaml' },
  },
  spec: {
    ...{ type: 'bucket', owner: 'studio', vendor: 'google' },
    externalId: `acme-${name}`,
    ...spec,
  } as Entity['spec'],
});

/** As much of Temporal as is used. */
class FakeTemporal {
  readonly runs = new Map<string, any>();
  /** Those that a list has, which can be behind. */
  listed: any[] = [];
  readonly queries: string[] = [];
  isDown = false;

  getClient = async () => {
    if (this.isDown) throw new Error('down');
    return {
      withDeadline: (_: number, work: () => unknown) => work(),
      workflow: {
        start: async (type: string, options: any) => {
          const id = options.workflowId;
          if (this.runs.get(id)?.status.name === 'RUNNING') {
            throw Object.assign(new Error('x'), {
              name: 'WorkflowExecutionAlreadyStartedError',
            });
          }
          this.runs.set(id, {
            ...{ type, options, memo: options.memo, historyLength: 2 },
            ...{ status: { name: 'RUNNING' }, startTime: new Date(0) },
            ...{ workflowId: id, runId: `temporal-${options.memo.run}` },
          });
        },
        list: ({ query }: { query: string }) => {
          this.queries.push(query);
          const { listed } = this;
          return (async function* all() {
            yield* listed;
          })();
        },
        getHandle: (id: string) => ({
          describe: async () => {
            if (!this.runs.has(id)) {
              throw Object.assign(new Error('x'), {
                name: 'WorkflowNotFoundError',
              });
            }
            return this.runs.get(id);
          },
          result: async () => {
            throw this.runs.get(id).error;
          },
        }),
      },
    } as any;
  };

  /** The only run. */
  get last() {
    return [...this.runs.values()].at(-1);
  }
}

const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0).reverse()) await fn();
});

async function start(
  options: {
    canEdit?: boolean;
    media?: object;
    spec?: object;
    namespace?: string;
    /** More entities. */
    buckets?: Entity[];
    /** Whether /media is mounted. */
    mounts?: boolean;
    /** `spec.media` of the bucket raw. */
    rawMedia?: object;
    /** Names of more assets like the first. */
    more?: string[];
    location?: string;
    /** Names of permissions that nobody has. */
    denied?: string[];
    hasTemporal?: boolean;
  } = {},
) {
  const { canEdit = true, namespace = 'default' } = options;
  const { denied = [], hasTemporal = true } = options;
  const data = {
    media: {
      buckets: { locations: ['/buckets/'] },
      defaults: { entityBucket: 'library' },
      ...options.media,
    },
    ...(options.mounts && {
      storage: {
        mounts: {
          entity: 'component:default/app',
          paths: [{ path: '/media', folder: '/not/here' }],
        },
      },
    }),
    ...(hasTemporal && {
      temporal: { connections: [{ name: 'x', address: 'localhost:1' }] },
    }),
  };
  const config = new ConfigReader(data);
  const beach: Entity = {
    ...parse(YAML),
    metadata: {
      ...{ name: 'beach', namespace },
      annotations: {
        'backstage.io/managed-by-location':
          options.location ?? `media-bucket:${LIBRARY}/assets/beach/asset.yaml`,
      },
    },
    spec: { ...parse(YAML).spec, ...options.spec },
  };
  const catalog = catalogServiceMock({
    entities: [
      bucket('library'),
      bucket('raw', options.rawMedia && { media: options.rawMedia }),
      bucket('open', { publicAccess: true }),
      { ...bucket('mock', {}), kind: 'User' },
      ...(options.buckets ?? []),
      beach,
      ...(options.more ?? []).map(name => ({
        ...beach,
        metadata: {
          name,
          annotations: {
            'backstage.io/managed-by-location': `media-bucket:${LIBRARY}/assets/${name}/asset.yaml`,
          },
        },
      })),
    ],
  });
  const storage = createInMemoryStorageService({ config });
  const open = (name: string) =>
    storage.connect({ vendor: 'google', bucket: `acme-${name}` });
  const put = async (name: string, key: string, text: string) =>
    (await open(name)).put(key, Buffer.from(text), {
      contentType: 'text/plain',
    });
  const text = async (key: string, name = 'library') =>
    (await (await open(name)).download(key)).toString();
  await put('raw', 'beach.mov', '0123456789');
  await put('library', 'assets/beach/asset.yaml', YAML);
  for (const name of options.more ?? []) {
    const yaml = YAML.replace('name: beach', `name: ${name}`);
    await put('library', `assets/${name}/asset.yaml`, yaml);
  }
  const temporal = new FakeTemporal();
  const audit: any[] = [];
  /** How many decisions each request asked for. */
  const authorized: number[] = [];
  const scheduler = mockServices.scheduler();
  const actions = actionsRegistryServiceMock();
  const backend = await startTestBackend({
    features: [
      mediaPlugin,
      // Only runs tasks when told to.
      createServiceFactory({
        service: coreServices.scheduler,
        deps: {},
        factory: () => scheduler,
      }),
      createServiceFactory({
        service: actionsRegistryServiceRef,
        deps: {},
        factory: () => actions,
      }),
      mockServices.rootConfig.factory({ data }),
      mockServices.httpAuth.factory({
        defaultCredentials: mockCredentials.none(),
      }),
      mockServices.userInfo.mock({
        getUserInfo: async () => ({
          userEntityRef: 'user:default/mock',
          ownershipEntityRefs: ['user:default/mock', 'group:default/studio'],
        }),
      }).factory,
      mockServices.permissions.mock({
        authorize: async (requests: any[]) => {
          authorized.push(requests.length);
          return requests.map(({ permission }) => ({
            result:
              canEdit && !denied.includes(permission.name)
                ? AuthorizeResult.ALLOW
                : AuthorizeResult.DENY,
          })) as any;
        },
      }).factory,
      mockServices.auditor.mock({
        createEvent: async (event: any) => ({
          success: async () => {
            audit.push({ id: event.eventId, ...event.meta });
          },
          fail: async ({ error }: any) => {
            audit.push({ id: event.eventId, ...event.meta, error: error.name });
          },
        }),
      }).factory,
      createServiceFactory({
        service: catalogServiceRef,
        deps: {},
        factory: () => catalog as any,
      }),
      createServiceFactory({
        service: eventsServiceRef,
        deps: {},
        factory: () => ({ publish: async () => {}, subscribe: async () => {} }),
      }),
      createServiceFactory({
        service: temporalClientServiceRef,
        deps: {},
        factory: () => temporal as any,
      }),
      createServiceFactory({
        service: mediaStoresServiceRef,
        deps: {},
        factory: () =>
          createMediaStoresService({
            config,
            s3: createInMemoryS3Service({ config }),
            gcs: createInMemoryGcsService({ config }),
            catalog: { auth: mockServices.auth(), catalog, storage },
          }),
      }),
    ],
  });
  cleanup.push(() => backend.stop());
  const user = mockCredentials.user.header();
  const service = mockCredentials.service.header({
    onBehalfOf: mockCredentials.service(),
    targetPluginId: 'media',
  });
  const base = `/api/media/workflows/${namespace}/beach`;
  const list = () =>
    request(backend.server).get(base).set('Authorization', user);
  const run = (id: string) =>
    request(backend.server).post(`${base}/${id}`).set('Authorization', user);
  const get = (path: string) =>
    request(backend.server)
      .get(`/api/media/${path}`)
      .set('Authorization', user);
  /** As a worker, for the last run. */
  const worker = (
    method: 'get' | 'put',
    path = '',
    id = temporal.last?.options.args[0].run,
  ) =>
    request(backend.server)
      [method](`/api/media/runs/${id}${path}`)
      .set('Authorization', service);
  const upload = (role: string, body = 'made', type = 'video/mp4') =>
    worker('put', `/outputs/${role}`)
      .set('Content-Type', type)
      .send(Buffer.from(body));
  return {
    ...{ server: backend.server, audit, list, run, worker, upload },
    authorized,
    ...{ actions, temporal, text, put, user, get, catalog, scheduler },
  };
}

const idsOf = ({ body }: any) => body.workflows.map(({ id }: any) => id);

describe('/workflows', () => {
  it('lists what the user can run, and starts one at a time', async () => {
    const { audit, list, run, temporal } = await start();
    expect((await list()).body).toEqual({
      workflows: [
        expect.objectContaining({ id: 'proxy', title: 'Generate proxy' }),
        expect.objectContaining({ id: 'thumbnail' }),
        expect.objectContaining({ id: 'metadata' }),
      ],
    });
    const { status, body } = await run('proxy');
    expect(status).toBe(202);
    expect(body).toMatchObject({ id: 'proxy', run: { state: 'waiting' } });
    expect(temporal.last).toMatchObject({
      type: 'generateProxyWorkflow',
      options: {
        taskQueue: 'media',
        workflowId: expect.stringMatching(/^media-proxy-[0-9a-f]{32}$/),
        args: [
          {
            asset: 'mediaasset:default/beach',
            workflow: 'proxy',
            run: expect.stringMatching(/^[0-9a-f-]{36}$/),
          },
        ],
      },
    });
    expect((await run('proxy')).status).toBe(409);
    temporal.last.historyLength = 5;
    expect((await list()).body.workflows[0].run.state).toBe('running');
    expect((await run('thumbnail')).status).toBe(202);
    expect(audit).toMatchObject([
      { id: 'asset-workflow-start', workflow: 'proxy' },
      { workflow: 'proxy', error: 'ConflictError' },
      { workflow: 'thumbnail' },
    ]);
  });

  it('says how a run ended, with only reasons that are for users', async () => {
    const { list, run, temporal } = await start();
    await run('proxy');
    const closeTime = new Date(1000);
    Object.assign(temporal.last, {
      status: { name: 'FAILED' },
      closeTime,
      error: Object.assign(new Error('outer'), {
        cause: Object.assign(new Error('No picture'), { type: 'MediaProblem' }),
      }),
    });
    const last = async () => (await list()).body.workflows[0].run;
    expect(await last()).toMatchObject({
      state: 'failed',
      reason: 'No picture',
    });
    temporal.last.error = new Error('gs://secret');
    expect((await last()).reason).not.toContain('secret');
    temporal.last.status = { name: 'COMPLETED' };
    expect(await last()).toEqual({
      state: 'done',
      startedAt: new Date(0).toISOString(),
      finishedAt: closeTime.toISOString(),
    });
  });

  it('has none for people who may not edit the asset', async () => {
    const { list, run, temporal } = await start({ canEdit: false });
    expect((await list()).body).toEqual({ workflows: [] });
    expect((await run('proxy')).status).toBe(404);
    expect(temporal.runs.size).toBe(0);
  });

  it('checks allow and filter from the config for each start', async () => {
    const mine = { title: 'M', workflowType: 'mine', taskQueue: 'mine' };
    const { list, run, temporal } = await start({
      media: {
        workflows: {
          proxy: { allow: ['group:default/admins'] },
          thumbnail: { filter: { 'spec.type': 'image' } },
          mine: { ...mine, allow: ['group:default/studio'] },
          theirs: { ...mine, allow: ['user:default/kim'] },
        },
      },
    });
    expect(idsOf(await list())).toEqual(['metadata', 'mine']);
    for (const id of ['proxy', 'thumbnail', 'theirs', 'nothing']) {
      expect((await run(id)).status).toBe(404);
    }
    expect((await run('mine')).status).toBe(202);
    expect(temporal.last.type).toBe('mine');
  });

  it('says so if Temporal is down', async () => {
    const { list, run, temporal } = await start();
    temporal.isDown = true;
    expect((await list()).body).toMatchObject({ isUnavailable: true });
    expect((await run('proxy')).status).toBe(503);
  });

  it('does not start what could not write its result', async () => {
    const { run } = await start({ location: 'url:https://git.example/a.yaml' });
    const { status, body } = await run('proxy');
    expect(status).toBe(400);
    expect(body.error.message).toContain('https://git.example/a.yaml');
  });
});

describe('actions', () => {
  const USER = mockCredentials.user();
  const BEACH = 'mediaasset:default/beach';
  type App = Awaited<ReturnType<typeof start>>;

  const list = async ({ actions }: App, asset = BEACH, credentials = USER) => {
    const { output } = await actions.invoke({
      ...{ id: 'test:list-asset-workflows', input: { asset }, credentials },
    });
    return output as any;
  };
  const run = async (
    { actions }: App,
    assets: string[],
    workflow = 'proxy',
    credentials: any = USER,
  ) => {
    const { output } = await actions.invoke({
      id: 'test:run-asset-workflow',
      input: { assets, workflow },
      credentials,
    });
    return output as any;
  };

  it('starts a workflow, follows it, and audits who that was', async () => {
    const app = await start();
    expect((await list(app)).workflows.map(({ id }: any) => id)).toEqual([
      'proxy',
      'thumbnail',
      'metadata',
    ]);
    expect(await run(app, ['beach'])).toEqual({ started: [BEACH], failed: [] });
    expect(app.temporal.last).toMatchObject({
      type: 'generateProxyWorkflow',
      options: { args: [{ asset: BEACH, workflow: 'proxy' }] },
    });
    expect((await list(app)).workflows[0].run.state).toBe('waiting');
    // It has a run, so that the worker gets the files.
    expect((await app.worker('get')).status).toBe(200);
    expect(app.audit).toEqual([
      {
        id: 'asset-workflow-start',
        asset: BEACH,
        workflow: 'proxy',
        user: 'user:default/mock',
      },
    ]);
  });

  it('tries every asset, and says which failed', async () => {
    const more = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'];
    const app = await start({ more });
    await run(app, [BEACH]);
    const output = await run(app, [BEACH, 'nothing', ...more, 'a1']);
    expect(output.started.sort()).toEqual(
      more.map(name => `mediaasset:default/${name}`),
    );
    expect(output.failed).toHaveLength(2);
    expect(output.failed).toEqual(
      expect.arrayContaining([
        { asset: BEACH, reason: 'This is running for the asset already' },
        {
          asset: 'mediaasset:default/nothing',
          reason: 'Media asset not found',
        },
      ]),
    );
    expect(app.temporal.runs.size).toBe(7);
  });

  it('fails if it could start none', async () => {
    const app = await start();
    await run(app, [BEACH]);
    await expect(run(app, [BEACH])).rejects.toMatchObject({
      name: 'ConflictError',
      message: `${BEACH}: This is running for the asset already`,
    });
    await expect(run(app, [BEACH, 'nothing'])).rejects.toMatchObject({
      name: 'ServiceUnavailableError',
    });
  });

  it.each([
    [['resource:default/library'], 'is not a media asset'],
    [[''], 'is not an entity ref'],
    [[], 'Invalid input'],
    [Array.from({ length: 51 }, (_, i) => `a${i}`), 'Invalid input'],
  ])('starts nothing if the input is wrong: %#', async (bad, message) => {
    const app = await start();
    const assets = bad.length === 1 ? [BEACH, ...bad] : bad;
    await expect(run(app, assets)).rejects.toMatchObject({
      name: 'InputError',
      message: expect.stringContaining(message),
    });
    expect(app.temporal.runs.size).toBe(0);
    expect(app.audit).toEqual([]);
  });

  it('is not for viewers of the asset', async () => {
    const app = await start({ canEdit: false });
    expect(await list(app)).toEqual({ workflows: [] });
    await expect(run(app, [BEACH])).rejects.toMatchObject({
      name: 'NotFoundError',
    });
    expect(app.temporal.runs.size).toBe(0);
    expect(app.audit).toMatchObject([
      { user: 'user:default/mock', error: 'NotFoundError' },
    ]);
  });

  it('is not for static tokens', async () => {
    const app = await start();
    const service: any = mockCredentials.service();
    for (const attempt of [
      list(app, BEACH, service),
      run(app, [BEACH], 'proxy', service),
    ]) {
      await expect(attempt).rejects.toMatchObject({ name: 'NotAllowedError' });
    }
    expect(app.temporal.runs.size).toBe(0);
    expect(app.audit).toMatchObject([{ error: 'NotAllowedError' }]);
  });

  it('checks allow, and that Backstage can change the YAML', async () => {
    const app = await start({
      media: { workflows: { proxy: { allow: ['group:default/admins'] } } },
      location: 'url:https://git.example/a.yaml',
    });
    await expect(run(app, [BEACH], 'proxy')).rejects.toMatchObject({
      name: 'NotFoundError',
    });
    await expect(run(app, [BEACH], 'thumbnail')).rejects.toMatchObject({
      name: 'InputError',
      message: expect.stringContaining('https://git.example/a.yaml'),
    });
  });

  it('has the same answer for a hidden asset as for none', async () => {
    const app = await start({ more: ['hidden'] });
    const { getEntityByRef } = app.catalog;
    app.catalog.getEntityByRef = async (ref: any, options: any) =>
      String(ref).endsWith('/hidden') &&
      options.credentials.principal.type === 'user'
        ? undefined
        : getEntityByRef.call(app.catalog, ref, options);
    const messages = [];
    for (const name of ['hidden', 'missing']) {
      for (const attempt of [list(app, name), run(app, [name])]) {
        const error = await attempt.catch(e => e);
        expect(error.name).toBe('NotFoundError');
        messages.push(error.message.replace(name, 'X'));
      }
    }
    expect(messages.slice(0, 2)).toEqual(messages.slice(2));
  });

  it('says so if Temporal is down, or not there', async () => {
    const down = await start();
    down.temporal.isDown = true;
    expect(await list(down)).toMatchObject({ isUnavailable: true });
    await expect(run(down, [BEACH])).rejects.toMatchObject({
      name: 'ServiceUnavailableError',
      message: expect.stringContaining('Try again later'),
    });
    const none = await start({ hasTemporal: false });
    expect(await list(none)).toEqual({ workflows: [] });
    await expect(run(none, [BEACH])).rejects.toMatchObject({
      name: 'ServiceUnavailableError',
      message: expect.stringContaining('no Temporal cluster'),
    });
  });
});

describe('/workflow-runs', () => {
  it('lists runs, with how they went', async () => {
    const { get, run, temporal } = await start();
    expect((await get('workflow-runs')).body).toEqual({ runs: [] });
    expect(temporal.queries).toEqual([]);
    await run('proxy');
    const proxy = temporal.last;
    await run('thumbnail');
    const thumbnail = temporal.last;
    Object.assign(proxy, {
      status: { name: 'FAILED' },
      closeTime: new Date(1000),
      error: Object.assign(new Error('No picture'), { type: 'MediaProblem' }),
    });
    // The other is so new that the list doesn't have it.
    temporal.listed = [proxy, { memo: {} }, { memo: { run: 'another' } }];
    const { body } = await get('workflow-runs');
    expect(body.runs).toHaveLength(2);
    expect(body.runs).toEqual(
      expect.arrayContaining([
        {
          id: proxy.runId,
          asset: 'mediaasset:default/beach',
          workflowTitle: 'Generate proxy',
          startedBy: 'user:default/mock',
          state: 'failed',
          reason: 'No picture',
          startedAt: new Date(0).toISOString(),
          finishedAt: new Date(1000).toISOString(),
          temporal: {
            namespace: 'default',
            workflowId: proxy.workflowId,
            runId: proxy.runId,
          },
        },
        expect.objectContaining({ id: thumbnail.runId, state: 'waiting' }),
      ]),
    );
    expect(temporal.queries[0]).toMatch(
      /^WorkflowId STARTS_WITH 'media-' AND StartTime >= '[\d-]+T[\d:.]+Z'$/,
    );
  });

  it('never gives away the secret of a run', async () => {
    const { get, run, temporal } = await start();
    await run('proxy');
    const secret = temporal.last.options.args[0].run;
    temporal.last.runId = 'temporal-run';
    const { text } = await get('workflow-runs');
    expect(text).toContain('temporal-run');
    expect(text).not.toContain(secret);
  });

  it('leaves out assets that the user may not edit or see', async () => {
    const { catalog, get, run, temporal } = await start({
      denied: ['temporal.workflow.read'],
    });
    await run('proxy');
    const [found] = (await get('workflow-runs')).body.runs;
    expect(found.asset).toBe('mediaasset:default/beach');
    expect(found).not.toHaveProperty('temporal');
    jest
      .spyOn(catalog, 'getEntitiesByRefs')
      .mockResolvedValue({ items: [undefined] });
    expect((await get('workflow-runs')).body).toEqual({ runs: [] });
    expect(temporal.runs.size).toBe(1);
  });

  it('gives as many as asked for, and checks access to a few at a time', async () => {
    const more = Array.from({ length: 249 }, (_, i) => `clip-${i}`);
    const { authorized, get } = await start({ more });
    const startedAt = new Date();
    const list = jest.spyOn(RunStore.prototype, 'list').mockResolvedValue(
      ['beach', ...more].map(name => ({
        ...{ id: name, assetRef: `mediaasset:default/${name}` },
        ...{ workflow: 'proxy', namespace: 'default', temporalId: name },
        ...{ startedBy: 'user:default/jane', startedAt },
        outcome: {
          ...{ state: 'done' as const, runId: name },
          startedAt: startedAt.toISOString(),
        },
      })),
    );
    cleanup.push(async () => list.mockRestore());

    const { body: first } = await get('workflow-runs');
    expect(first.runs).toHaveLength(50);
    expect(first.hasMore).toBe(true);
    // One is for Temporal. It doesn't look at more assets than it has to.
    expect([...authorized].sort()).toEqual([1, 100]);

    authorized.length = 0;
    const { body: all } = await get('workflow-runs?limit=250');
    expect(all.runs.map(({ id }: any) => id)).toEqual(['beach', ...more]);
    expect(all).not.toHaveProperty('hasMore');
    expect(Math.max(...authorized)).toBe(100);

    for (const limit of ['0', '1.5', 'x', '1001']) {
      expect((await get(`workflow-runs?limit=${limit}`)).status).toBe(400);
    }
  });

  it('leaves out runs for people who may only see the asset', async () => {
    const denied: string[] = [];
    const { get, run } = await start({ denied });
    await run('proxy');
    denied.push('media.asset.update');
    expect((await get('workflow-runs')).body).toEqual({ runs: [] });
  });

  it('says so if Temporal is down, or not there', async () => {
    const { get, run, temporal } = await start();
    await run('proxy');
    temporal.isDown = true;
    expect((await get('workflow-runs')).body).toEqual({
      runs: [],
      isUnavailable: true,
    });
    const without = await start({ hasTemporal: false });
    expect((await without.get('workflow-runs')).body).toEqual({
      runs: [],
      isOff: true,
    });
  });
});

describe('/workflow-runs of an asset', () => {
  const PATH = 'workflow-runs/default/beach';
  const fail = (run: any, reason: string) =>
    Object.assign(run, {
      status: { name: 'FAILED' },
      closeTime: new Date(1000),
      error: Object.assign(new Error(reason), { type: 'MediaProblem' }),
    });
  const forget = (temporal: FakeTemporal) => {
    temporal.runs.clear();
    temporal.listed = [];
  };

  it('has every run, the newest first, also of the same workflow', async () => {
    const { get, run, temporal } = await start();
    const secrets: string[] = [];
    for (const reason of ['First', 'Second', 'Third']) {
      await run('proxy');
      secrets.push(temporal.last.options.args[0].run);
      temporal.last.runId = reason;
      fail(temporal.last, reason);
      await get(PATH);
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    forget(temporal);
    const { body, text } = await get(PATH);
    expect(body.runs.map(({ reason }: any) => reason)).toEqual([
      'Third',
      'Second',
      'First',
    ]);
    expect(body).not.toHaveProperty('hasMore');
    for (const secret of secrets) {
      expect(text).not.toContain(secret);
    }
    const { body: part } = await get(`${PATH}?limit=2`);
    expect(part).toMatchObject({ hasMore: true });
    expect(part.runs).toHaveLength(2);
    for (const limit of ['0', '1.5', 'x', '1001']) {
      expect((await get(`${PATH}?limit=${limit}`)).status).toBe(400);
    }
    // The list of all has them too.
    expect((await get('workflow-runs')).body.runs).toHaveLength(3);
  });

  it('saves how a run ended without anyone looking', async () => {
    const { get, run, scheduler, temporal } = await start();
    await run('proxy');
    fail(temporal.last, 'No picture');
    await scheduler.triggerTask('media-save-run-outcomes');
    temporal.isDown = true;
    const { body } = await get(PATH);
    // It doesn't have to ask Temporal, so it doesn't matter that it is down.
    expect(body).toEqual({
      runs: [
        expect.objectContaining({ state: 'failed', reason: 'No picture' }),
      ],
    });
  });

  it('does not save a wrong reason if Temporal fails while it is asked', async () => {
    const { get, run, temporal } = await start();
    await run('proxy');
    fail(temporal.last, 'No picture');
    const { error } = temporal.last;
    temporal.last.error = Object.assign(new Error('x'), {
      name: 'ServiceError',
    });
    expect((await get(PATH)).body).toEqual({ runs: [], isUnavailable: true });
    temporal.last.error = error;
    expect((await get(PATH)).body.runs[0].reason).toBe('No picture');
  });

  it('has only those of the asset', async () => {
    const { catalog, get, run } = await start();
    await run('proxy');
    const found = await catalog.getEntityByRef('mediaasset:default/beach');
    jest.spyOn(catalog, 'getEntityByRef').mockResolvedValue({
      ...found!,
      metadata: { name: 'other' },
    });
    expect((await get('workflow-runs/default/other')).body).toEqual({
      runs: [],
    });
  });

  it('refuses those who may not edit or see the asset', async () => {
    const { get } = await start({ denied: ['media.asset.update'] });
    expect((await get(PATH)).status).toBe(403);
    expect((await get('workflow-runs/default/none')).status).toBe(404);
  });

  it('says so if there is no Temporal', async () => {
    const { get } = await start({ hasTemporal: false });
    expect((await get(PATH)).body).toEqual({ runs: [], isOff: true });
  });
});

describe('/imports', () => {
  const info = `imports?bucket=${encodeURIComponent(RAW)}`;

  it('offers the built-in workflows that the user may run', async () => {
    const mine = { title: 'M', workflowType: 'mine', taskQueue: 'mine' };
    const { get } = await start({
      media: {
        workflows: { mine, thumbnail: { allow: ['group:default/admins'] } },
      },
    });
    expect((await get(info)).body.workflows).toEqual([
      expect.objectContaining({ id: 'proxy', types: ['image', 'video'] }),
      expect.objectContaining({
        id: 'metadata',
        types: ['image', 'video', 'audio'],
      }),
    ]);
  });

  it('says which are automatic, whoever may run them', async () => {
    const { get } = await start({
      media: {
        workflows: {
          proxy: { enabled: false, automatic: true },
          thumbnail: { automatic: true, allow: ['group:default/admins'] },
        },
      },
    });
    const { workflows } = (await get(info)).body;
    expect(workflows).toEqual([
      expect.objectContaining({ id: 'thumbnail', isAutomatic: true }),
      expect.objectContaining({ id: 'metadata' }),
    ]);
    expect(workflows[1]).not.toHaveProperty('isAutomatic');
  });

  it('offers none without Temporal', async () => {
    const { get } = await start({ hasTemporal: false });
    const { status, body } = await get(info);
    expect(status).toBe(200);
    expect(body).not.toHaveProperty('workflows');
  });
});

describe('/storage', () => {
  it('gives the default buckets to those who are signed in', async () => {
    const { get, server } = await start({
      media: { defaults: { entityBucket: 'library', proxyBucket: 'raw' } },
    });
    expect((await get('storage')).body).toEqual({
      entityBucket: LIBRARY,
      thumbnailBucket: LIBRARY,
      proxyBucket: RAW,
    });
    expect((await request(server).get('/api/media/storage')).status).toBe(401);
  });
});

describe('/runs', () => {
  it('gives a worker the asset and its files while it runs', async () => {
    const { run, server, temporal, user, worker } = await start();
    await run('proxy');
    expect((await worker('get')).body).toMatchObject({
      ...{ asset: 'mediaasset:default/beach', workflow: 'proxy' },
      ...{ type: 'video', source: 0, files: [{ path: 'beach.mov' }] },
    });
    expect((await worker('get')).body).not.toHaveProperty('sourceFolder');
    const part = await worker('get', '/files/0').set('Range', 'bytes=2-4');
    expect(part.status).toBe(206);
    expect(part.body.toString()).toBe('234');
    expect((await worker('get', '/files/1')).status).toBe(404);

    const id = temporal.last.options.args[0].run;
    const asUser = await request(server)
      .get(`/api/media/runs/${id}`)
      .set('Authorization', user);
    expect(asUser.status).toBe(403);
    expect((await request(server).get(`/api/media/runs/${id}`)).status).toBe(
      401,
    );
  });

  it('says which folder the source is in', async () => {
    const file = { role: 'original', path: 'a.mov', mimeType: 'video/mp4' };
    const { run, worker } = await start({
      media: { stores: [{ name: 'nas', type: 'file', root: '/not/here' }] },
      spec: { files: [{ ...file, store: 'nas' }] },
    });
    await run('proxy');
    expect((await worker('get')).body.sourceFolder).toBe('/not/here');
  });

  it('gives nothing for a run that ended or that Backstage did not start', async () => {
    const { run, temporal, worker, upload } = await start();
    await run('proxy');
    const { memo } = temporal.last;
    temporal.last.memo = { run: 'another' };
    expect((await worker('get')).status).toBe(404);
    temporal.last.memo = memo;
    temporal.last.status = { name: 'COMPLETED' };
    expect((await worker('get')).status).toBe(404);
    expect((await upload('proxy')).status).toBe(404);
    const made = '00000000-0000-4000-8000-000000000000';
    expect((await worker('get', '', made)).status).toBe(404);
    expect((await worker('get', '', 'x')).status).toBe(404);
  });

  it('puts files beside the YAML, and adds them to it', async () => {
    const { audit, run, text, worker } = await start();
    await run('proxy');
    const send = (body: string) =>
      worker('put', '/outputs/proxy?width=1280&height=720&codec=h264')
        .set('Content-Type', 'video/mp4')
        .send(Buffer.from(body));
    expect((await send('one')).status).toBe(200);
    expect((await send('second')).status).toBe(200);
    expect(await text('assets/beach/proxy.mp4')).toBe('second');
    const yaml = await text('assets/beach/asset.yaml');
    expect(yaml).toContain('# By hand.');
    expect(yaml).toContain('# for now');
    expect(parse(yaml).spec.files).toEqual([
      expect.objectContaining({ role: 'original', store: RAW }),
      {
        ...{ role: 'proxy', store: LIBRARY, path: 'assets/beach/proxy.mp4' },
        ...{ mimeType: 'video/mp4', size: 6, codec: 'h264' },
        ...{ width: 1280, height: 720 },
      },
    ]);
    expect(audit.at(-1)).toEqual({
      ...{ id: 'asset-workflow-result', asset: 'mediaasset:default/beach' },
      ...{ workflow: 'proxy', what: 'proxy', startedBy: 'user:default/mock' },
    });
  });

  it('goes by the buckets in the config', async () => {
    const defaults = { entityBucket: 'library', thumbnailBucket: 'raw' };
    const { run, text, upload } = await start({
      media: { defaults },
    });
    await run('thumbnail');
    expect((await upload('thumbnail', 'x', 'image/jpeg')).status).toBe(200);
    expect(await text('assets/beach/thumbnail.jpg', 'raw')).toBe('x');
  });

  describe('with places of the storage location', () => {
    const previews = bucket('previews');
    const rawMedia = {
      thumbnails: { bucket: 'previews', path: 'thumbs' },
      proxies: { bucket: 'open' },
    };
    const filesOf = async (text: (key: string) => Promise<string>) =>
      parse(await text('assets/beach/asset.yaml')).spec.files;

    it('puts files there, by their role', async () => {
      const { run, text, upload } = await start({
        rawMedia,
        buckets: [previews],
      });
      await run('thumbnail');
      expect((await upload('thumbnail', 't', 'image/jpeg')).status).toBe(200);
      await run('proxy');
      expect((await upload('proxy', 'p')).status).toBe(200);
      const thumbnail = 'thumbs/assets/beach/thumbnail.jpg';
      expect(await text(thumbnail, 'previews')).toBe('t');
      expect(await text('assets/beach/proxy.mp4', 'open')).toBe('p');
      expect((await filesOf(text)).slice(1)).toEqual([
        expect.objectContaining({
          ...{ store: 'resource:default/previews', path: thumbnail },
        }),
        expect.objectContaining({
          ...{ store: 'resource:default/open', path: 'assets/beach/proxy.mp4' },
        }),
      ]);
    });

    it('replaces a result from when it was another place', async () => {
      const made = { role: 'thumbnail', mimeType: 'image/png' };
      const byHand = { ...made, store: RAW, path: 'covers/thumbnail.png' };
      const labelled = {
        ...{ ...made, label: 'Small', store: LIBRARY },
        path: 'assets/beach/thumbnail-small.png',
      };
      const { run, put, text, upload } = await start({
        rawMedia,
        buckets: [previews],
      });
      await put('library', 'assets/beach/thumbnail.png', 'old');
      const yaml = parse(YAML);
      yaml.spec.files.push(
        { ...made, store: LIBRARY, path: 'assets/beach/thumbnail.png' },
        byHand,
        { ...made, store: RAW, path: 'x/assets/beach/thumbnail.webp' },
        labelled,
      );
      await put('library', 'assets/beach/asset.yaml', stringify(yaml));
      await run('thumbnail');
      expect((await upload('thumbnail', 't', 'image/jpeg')).status).toBe(200);
      expect((await filesOf(text)).slice(1)).toEqual([
        expect.objectContaining({ store: 'resource:default/previews' }),
        byHand,
        labelled,
      ]);
      expect(await text('assets/beach/thumbnail.png')).toBe('old');
    });

    const nas = {
      ...bucket('nas'),
      spec: {
        type: 'filesystem',
        mounts: [{ by: 'component:default/app', path: '/media' }],
      },
    };
    const theirs = {
      ...bucket('theirs'),
      metadata: {
        name: 'theirs',
        annotations: { 'backstage.io/managed-by-location': 'file:/x.yaml' },
      },
    };
    it.each([
      ['is not there', { bucket: 'none' }, 404, 'resource:default/none'],
      ['is from elsewhere', { bucket: 'theirs' }, 404, 'default/theirs'],
      ['is a file system', { bucket: 'nas' }, 400, 'resource:default/nas'],
      ['has a mistake', { bucket: 'previews', pth: 'x' }, 400, 'pth'],
    ])('fails if it %s', async (_, place, status, message) => {
      const { run, text, upload } = await start({
        rawMedia: { thumbnails: place },
        buckets: [previews, nas, theirs],
        mounts: true,
      });
      await run('thumbnail');
      const res = await upload('thumbnail', 't', 'image/jpeg');
      expect(res.status).toBe(status);
      expect(res.body.error.message).toContain(message);
      await expect(text('assets/beach/thumbnail.jpg')).rejects.toThrow();
      expect(await text('assets/beach/asset.yaml')).toBe(YAML);
    });

    it('refuses a public one for a restricted asset', async () => {
      const { run, text, upload } = await start({
        rawMedia,
        spec: { access: { readers: ['user:default/jane'] } },
      });
      await run('proxy');
      expect((await upload('proxy', 'p')).status).toBe(400);
      await expect(text('assets/beach/proxy.mp4', 'open')).rejects.toThrow();
    });
  });

  it.each([
    ['original', 'video/mp4', 'x', {}],
    ['nothing', 'video/mp4', 'x', {}],
    ['other', 'video/mp4', 'x', {}],
    ['proxy', 'text/html', 'x', {}],
    ['proxy', 'video/mp4', '', {}],
    ['proxy', 'video/mp4', 'x', { namespace: 'films' }],
    [
      'proxy',
      'video/mp4',
      'x',
      {
        media: { defaults: { entityBucket: 'library', proxyBucket: 'open' } },
        spec: { access: { readers: ['user:default/jane'] } },
      },
    ],
  ])('refuses %s of type %s: %j %j', async (role, type, body, options) => {
    const { run, text, upload } = await start({
      ...options,
      // Backstage could write this one, if it had the same name.
      ...('namespace' in options && {
        media: {
          defaults: { entityBucket: 'library' },
          workflows: {
            mine: { title: 'M', workflowType: 'm', taskQueue: 'm' },
          },
        },
      }),
    } as any);
    expect((await run('namespace' in options ? 'mine' : 'proxy')).status).toBe(
      202,
    );
    expect((await upload(role, body, type)).status).toBe(400);
    expect(await text('assets/beach/asset.yaml')).toBe(YAML);
  });

  it('adds metadata, and keeps what people wrote', async () => {
    const { run, text, worker } = await start();
    await run('metadata');
    const send = (body: object) => worker('put', '/metadata').send(body);
    const file = { store: RAW, path: 'beach.mov' };
    const sha256 = 'a1'.repeat(32);
    const found = {
      file: {
        ...{ ...file, size: 10, width: 1920, height: 1080, codec: 'hevc' },
        sha256,
      },
      duration: 12.5,
      capturedAt: '2026-07-04',
      metadata: {
        camera: 'Google Pixel',
        location: { latitude: 1.5, longitude: -2 },
        exposure: { iso: 100, flash: false },
        credits: { keywords: ['beach'] },
      },
    };
    expect((await send(found)).status).toBe(204);
    const spec = async () => parse(await text('assets/beach/asset.yaml')).spec;
    expect(await spec()).toMatchObject({
      ...{ duration: 12.5, capturedAt: '2026-07-04' },
      ...{ metadata: found.metadata, files: [found.file] },
    });
    // It is there now, so it stays. Metadata is only from the last run.
    expect(
      (await send({ file, capturedAt: '2027-01-01', metadata: { lens: 'x' } }))
        .status,
    ).toBe(204);
    expect(await spec()).toMatchObject({
      ...{ capturedAt: '2026-07-04', metadata: { lens: 'x' } },
    });
    expect((await spec()).metadata).toEqual({ lens: 'x' });
    // So is the checksum, as the file may have changed since then.
    expect((await spec()).files[0]).not.toHaveProperty('sha256');

    for (const bad of [
      {},
      { file: { ...file, path: 'other.mov' } },
      { file, metadata: { hacked: true } },
      { file, metadata: { exposure: { hacked: true } } },
      { file: { ...file, sha256: 'nonsense' } },
      { file, metadata: { location: { latitude: 100, longitude: 0 } } },
      { file, duration: 'long' },
    ]) {
      expect((await send(bad)).status).toBe(400);
    }
  });

  it('keeps a location that was set by hand', async () => {
    const { put, run, text, worker } = await start();
    const location = { latitude: 39.7392, longitude: -104.9903 };
    await put(
      'library',
      'assets/beach/asset.yaml',
      `${YAML}  location: ${JSON.stringify(location)}\n`,
    );
    await run('metadata');
    const file = { store: RAW, path: 'beach.mov' };
    for (const metadata of [
      { location: { latitude: 1.5, longitude: -2 } },
      { lens: 'x' },
    ]) {
      const { status } = await worker('put', '/metadata').send({
        file,
        metadata,
      });
      expect(status).toBe(204);
      const { spec } = parse(await text('assets/beach/asset.yaml'));
      expect(spec).toMatchObject({ location });
      expect(spec.metadata).toEqual(metadata);
    }
  });

  it('takes results of several workflows at once', async () => {
    const { run, temporal, text, worker } = await start();
    const ids = [];
    for (const id of ['proxy', 'thumbnail', 'metadata']) {
      await run(id);
      ids.push(temporal.last.options.args[0].run);
    }
    const answers = await Promise.all([
      worker('put', '/outputs/proxy', ids[0])
        .set('Content-Type', 'video/mp4')
        .send(Buffer.from('p')),
      worker('put', '/outputs/thumbnail', ids[1])
        .set('Content-Type', 'image/jpeg')
        .send(Buffer.from('t')),
      worker('put', '/metadata', ids[2]).send({
        file: { store: RAW, path: 'beach.mov' },
        duration: 3,
      }),
    ]);
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 204]);
    const { spec } = parse(await text('assets/beach/asset.yaml'));
    expect(spec.duration).toBe(3);
    expect(spec.files.map(({ role }: any) => role).sort()).toEqual([
      'original',
      'proxy',
      'thumbnail',
    ]);
  });
});

describe('automatic workflows', () => {
  const REF = 'mediaasset:default/dunes';
  const automatic = { automatic: true };
  const mine = { title: 'M', workflowType: 'mine', taskQueue: 'mine' };
  const media = {
    workflows: {
      thumbnail: { ...automatic, allow: ['group:default/admins'] },
      metadata: automatic,
      mine: { ...mine, ...automatic, filter: { 'spec.type': 'audio' } },
    },
  };

  async function startImport(options: Parameters<typeof start>[0] = {}) {
    const backend = await start({ media, ...options });
    const { catalog, scheduler, server, temporal, text, user } = backend;
    const send = () =>
      request(server)
        .post('/api/media/imports')
        .set('Authorization', user)
        .send({
          ...{ bucket: RAW, path: 'beach.mov' },
          details: { title: 'Dunes', tags: [] },
          sharing: { owner: 'user:default/mock' },
        });
    /** As when the catalog has read it. */
    const show = async () => {
      const entity = parse(await text('assets/dunes/asset.yaml'));
      const original = catalog.getEntitiesByRefs.bind(catalog);
      jest
        .spyOn(catalog, 'getEntitiesByRefs')
        .mockImplementation(async (req, opts) => ({
          items: (await original(req, opts)).items.map((item, i) =>
            req.entityRefs[i] === REF ? entity : item,
          ),
        }));
    };
    const tick = () => scheduler.triggerTask('media-start-automatic-runs');
    const started = () => [...temporal.runs.values()].map(run => run.type);
    return { ...backend, send, show, tick, started };
  }
  const BOTH = ['generateThumbnailWorkflow', 'extractMetadataWorkflow'];

  afterEach(() => jest.useRealTimers());

  it('start once the catalog has the asset, whoever allow has', async () => {
    const { audit, get, send, show, started, temporal, tick } =
      await startImport();
    expect((await send()).status).toBe(201);
    await tick();
    expect(started()).toEqual([]);
    await show();
    await tick();
    expect(started().sort()).toEqual([...BOTH].sort());
    expect(temporal.last.options.args[0].asset).toBe(REF);
    expect(audit.filter(({ id }) => id === 'asset-workflow-start')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ...{ asset: REF, workflow: 'thumbnail', automatic: true },
          user: 'user:default/mock',
        }),
      ]),
    );
    // Also after they ended.
    temporal.runs.clear();
    await tick();
    expect(started()).toEqual([]);
    expect((await get('workflow-runs')).status).toBe(200);
  });

  it('start beside those that someone chose for many files', async () => {
    const { audit, get, server, show, started, tick, user } =
      await startImport();
    const post = (workflows: string[]) =>
      request(server)
        .post('/api/media/import-jobs')
        .set('Authorization', user)
        .send({
          ...{ bucket: RAW, files: [{ path: 'beach.mov', title: 'Dunes' }] },
          ...{ details: { tags: [] }, sharing: { owner: 'user:default/mock' } },
          workflows,
        });
    // Only for admins.
    expect((await post(['thumbnail'])).status).toBe(400);
    const { body, status } = await post(['proxy']);
    expect(status).toBe(201);
    let job = body;
    while (job.state === 'running') {
      await new Promise(resolve => setTimeout(resolve, 20));
      job = (await get(`import-jobs/${body.id}`)).body;
    }
    expect(job.imported).toBe(1);
    await show();
    await tick();
    expect(started().sort()).toEqual([...BOTH, 'generateProxyWorkflow'].sort());
    const starts = audit.filter(({ id }) => id === 'asset-workflow-start');
    expect(
      Object.fromEntries(starts.map(one => [one.workflow, one.automatic])),
    ).toEqual({ thumbnail: true, metadata: true, proxy: false });
  });

  it('wait while Temporal is down, without runs in the history', async () => {
    const add = jest.spyOn(RunStore.prototype, 'add');
    const { send, show, started, temporal, tick } = await startImport();
    await send();
    await show();
    temporal.isDown = true;
    await tick();
    await tick();
    expect(add).not.toHaveBeenCalled();
    temporal.isDown = false;
    await tick();
    expect(started()).toHaveLength(2);
    expect(add).toHaveBeenCalledTimes(2);
    add.mockRestore();
  });

  it('do not start again after a crash right after the start', async () => {
    const remove = jest
      .spyOn(PendingRunStore.prototype, 'remove')
      .mockRejectedValueOnce(new Error('crashed'));
    const { send, show, started, temporal, tick } = await startImport();
    await send();
    await show();
    await tick();
    expect(remove).toHaveBeenCalledTimes(1);
    expect(started()).toHaveLength(1);
    const first = temporal.last;
    // It was fast.
    first.status = { name: 'COMPLETED' };
    first.startTime = new Date();
    first.closeTime = new Date();
    await tick();
    expect(started()).toHaveLength(2);
    expect(temporal.runs.get(first.workflowId)).toBe(first);
    remove.mockRestore();
  });

  it('are given up after a day', async () => {
    const { send, show, started, tick } = await startImport();
    await send();
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now + 25 * 3_600_000);
    await tick();
    clock.mockRestore();
    await show();
    await tick();
    expect(started()).toEqual([]);
  });

  it('do not stop an import that they can not be saved for', async () => {
    const add = jest
      .spyOn(PendingRunStore.prototype, 'add')
      .mockRejectedValue(new Error('full'));
    const { send } = await startImport();
    expect((await send()).status).toBe(201);
    add.mockRestore();
  });

  it.each([
    [
      'on for a location',
      { workflows: { proxy: { automatic: true } } },
      ['proxy', 'thumbnail', 'metadata'],
    ],
    [
      'off for a location',
      { store: 'raw', workflows: { metadata: { automatic: false } } },
      ['thumbnail'],
    ],
    [
      'off if there is a mistake',
      { workflows: { metadata: { automatic: 'nope' } } },
      ['thumbnail'],
    ],
    ['off if none of it is clear', { workflow: {} }, []],
    [
      'never on if the app config turned them off',
      {
        workflows: {
          gone: { automatic: true },
          constructor: { automatic: true },
        },
      },
      ['thumbnail', 'metadata'],
    ],
  ])('can be %s', async (_, rawMedia, expected) => {
    const { get, send, show, temporal, tick } = await startImport({
      rawMedia,
      media: {
        workflows: {
          ...media.workflows,
          gone: { ...mine, enabled: false },
        },
      },
    });
    const { body } = await get(`imports?bucket=${encodeURIComponent(RAW)}`);
    expect(
      body.workflows
        .filter(({ isAutomatic }: any) => isAutomatic)
        .map(({ id }: any) => id),
    ).toEqual(expected);
    await send();
    await show();
    await tick();
    expect(
      [...temporal.runs.values()]
        .map(({ options }) => options.args[0].workflow)
        .sort(),
    ).toEqual([...expected].sort());
  });

  it('are not there without Temporal, or if none is automatic', async () => {
    const off = await startImport({ hasTemporal: false });
    expect((await off.send()).status).toBe(201);
    const none = await startImport({ media: {} });
    expect((await none.send()).status).toBe(201);
    await none.show();
    await none.tick();
    expect(none.started()).toEqual([]);
  });
});
