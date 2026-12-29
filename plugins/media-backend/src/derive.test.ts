import { createServiceFactory } from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { createInMemoryGcsService } from '@beverts312/backstage-plugin-gcs-node';
import {
  createMediaStoresService,
  mediaStoresServiceRef,
} from '@beverts312/backstage-plugin-media-node';
import { createInMemoryS3Service } from '@beverts312/backstage-plugin-s3-node';
import { temporalClientServiceRef } from '@beverts312/backstage-plugin-temporal-node';
import request from 'supertest';
import mediaPlugin from './index';

const named = (name: string, message = name) =>
  Object.assign(new Error(message), { name });

const asset = (name: string, scan: string): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: {
    name,
    namespace: 'default',
    annotations: { 'media.beverts312.io/scan': `${scan}/secret` },
  },
  spec: {
    type: 'video',
    owner: 'studio',
    files: [
      {
        role: 'original',
        store: 'archive',
        path: 'secret/clip.mov',
        mimeType: 'video/quicktime',
      },
    ],
  },
});

let stop: (() => Promise<void>) | undefined;
afterEach(async () => {
  await stop?.();
  stop = undefined;
});

async function start(options: { result?: any } = {}) {
  const data = {
    temporal: { connections: [{ name: 'local', address: 'x:1' }] },
    s3: { buckets: [{ name: 'acme-media' }] },
    media: {
      stores: [{ name: 'archive', type: 's3', bucket: 'acme-media' }],
      ingest: [
        {
          id: 'on',
          store: 'archive',
          layout: 'folder',
          derive: { thumbnail: true, proxy: true },
        },
        { id: 'off', store: 'archive', layout: 'folder' },
      ],
    },
  };
  const config = new ConfigReader(data);
  const stores = createMediaStoresService({
    config,
    s3: createInMemoryS3Service({ config }),
    gcs: createInMemoryGcsService({ config }),
  });
  const put = async (path: string) =>
    (await stores.store('archive')).put(path, Buffer.from('x'), {
      contentType: 'video/mp4',
    });
  await put('secret/clip.mov');

  const handle = { describe: jest.fn(), result: jest.fn() };
  handle.describe.mockRejectedValue(named('WorkflowNotFoundError'));
  const startWorkflow = jest.fn();
  const getClient = jest.fn(async () => ({
    withDeadline: (_: unknown, fn: () => unknown) => fn(),
    workflow: { start: startWorkflow, getHandle: () => handle },
  }));
  const permissions = mockServices.permissions.mock({
    authorize: async () => [
      { result: options.result ?? AuthorizeResult.ALLOW },
    ],
  });
  const logger = mockServices.logger.mock();
  const backend = await startTestBackend({
    features: [
      mediaPlugin,
      mockServices.rootConfig.factory({ data }),
      mockServices.httpAuth.factory({
        defaultCredentials: mockCredentials.none(),
      }),
      logger.factory,
      permissions.factory,
      catalogServiceMock.factory({
        entities: [asset('clip', 'on'), asset('plain', 'off')],
      }),
      createServiceFactory({
        service: mediaStoresServiceRef,
        deps: {},
        factory: () => stores,
      }),
      createServiceFactory({
        service: temporalClientServiceRef,
        deps: {},
        factory: () => ({ getClient } as any),
      }),
    ],
  });
  const { server } = backend;
  stop = () => backend.stop();
  const send = (method: 'get' | 'post', name = 'clip') =>
    request(server)
      [method](`/api/media/derived/default/${name}`)
      .set('Authorization', mockCredentials.user.header());
  return {
    server,
    put,
    send,
    stores,
    handle,
    startWorkflow,
    getClient,
    permissions,
    logs: () => JSON.stringify(logger.warn.mock.calls),
  };
}

const nothing = { missing: [], isArriving: false, state: 'idle' };

describe('/derived', () => {
  it('has what is missing made for an editor', async () => {
    const { send, startWorkflow, permissions } = await start();
    const missing = ['thumbnail', 'proxy'];
    expect((await send('get')).body).toEqual({ ...nothing, missing });
    const response = await send('post');
    expect(response.status).toBe(202);
    expect(response.body).toEqual({ ...nothing, missing, state: 'running' });
    const [[type, { workflowId, args, taskQueue }]] = startWorkflow.mock.calls;
    expect([type, taskQueue]).toEqual(['deriveMediaWorkflow', 'media']);
    expect(workflowId).not.toMatch(/secret|clip/);
    expect(args[0]).toMatchObject({
      thumbnail: 'secret/thumb.jpg',
      proxy: 'secret/proxy.mp4',
    });
    expect(permissions.authorize).toHaveBeenCalledWith(
      [
        {
          permission: expect.objectContaining({ name: 'media.asset.update' }),
          resourceRef: 'mediaasset:default/clip',
        },
      ],
      { credentials: mockCredentials.user() },
    );
    // Someone else was first, which is as good.
    startWorkflow.mockRejectedValue(
      named('WorkflowExecutionAlreadyStartedError'),
    );
    expect((await send('post')).status).toBe(202);
  });

  it('is only for editors, by token', async () => {
    const { server, send, startWorkflow, getClient } = await start({
      result: AuthorizeResult.DENY,
    });
    expect((await send('get')).body).toEqual(nothing);
    expect((await send('post')).status).toBe(403);
    for (const name of ['nothere', 'a%2Fb']) {
      expect((await send('post', name)).status).toBe(404);
    }
    // A cookie would let other sites do it.
    const byCookie = await request(server)
      .post('/api/media/derived/default/clip')
      .set('Cookie', mockCredentials.limitedUser.cookie());
    expect(byCookie.status).toBe(401);
    expect(startWorkflow).not.toHaveBeenCalled();
    expect(getClient).not.toHaveBeenCalled();
  });

  it('is off for scans without derive', async () => {
    const { send, startWorkflow } = await start();
    expect((await send('get', 'plain')).body).toEqual(nothing);
    expect((await send('post', 'plain')).status).toBe(409);
    expect(startWorkflow).not.toHaveBeenCalled();
  });

  it('leaves out what is there already', async () => {
    const { put, send, startWorkflow } = await start();
    await put('secret/thumb.jpg');
    expect((await send('get')).body).toEqual({
      ...nothing,
      missing: ['proxy'],
      isArriving: true,
    });
    await send('post');
    expect(startWorkflow.mock.calls[0][1].args[0]).not.toHaveProperty(
      'thumbnail',
    );
    await put('secret/proxy.mp4');
    expect((await send('post')).status).toBe(409);
  });

  it('says why it failed, but not what others say', async () => {
    const { send, handle, stores } = await start();
    const { etag } = (await (
      await stores.store('archive')
    ).head('secret/clip.mov'))!;
    const { createHash } = jest.requireActual('crypto');
    const version = createHash('sha256')
      .update(JSON.stringify([etag]))
      .digest('hex')
      .slice(0, 32);
    handle.describe.mockResolvedValue({
      status: { name: 'FAILED' },
      memo: { version, asked: ['thumbnail', 'proxy'] },
    });
    const fail = (type: string, message: string) =>
      handle.result.mockRejectedValue(
        Object.assign(new Error('Workflow failed'), {
          cause: Object.assign(new Error(message), { type }),
        }),
      );
    fail('MediaProblem', 'The file has no picture');
    expect((await send('get')).body).toMatchObject({
      state: 'failed',
      reason: 'The file has no picture',
    });
    fail('Error', 'connect to 10.0.0.1 failed');
    const { body } = await send('get');
    expect(body.state).toBe('failed');
    expect(body.reason).not.toContain('10.0.0.1');
  });

  it('says so if Temporal or the store is down, without details', async () => {
    const { send, getClient, stores, logs } = await start();
    getClient.mockRejectedValue(new Error('No connection to 10.0.0.1'));
    expect((await send('get')).body.state).toBe('unavailable');
    const post = await send('post');
    expect(post.status).toBe(503);
    expect(post.text).not.toContain('10.0.0.1');
    jest
      .spyOn(await stores.store('archive'), 'head')
      .mockRejectedValue(new Error('bucket acme-media: no access'));
    const get = await send('get');
    expect(get.status).toBe(503);
    expect(get.text + logs()).not.toContain('acme-media');
  });
});
