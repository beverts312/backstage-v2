import { permissionsServiceFactory } from '@backstage/backend-defaults/permissions';
import { schedulerServiceFactory } from '@backstage/backend-defaults/scheduler';
import {
  coreServices,
  createBackendPlugin,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import catalogBackend from '@backstage/plugin-catalog-backend';
import {
  catalogEntityDeletePermission,
  catalogEntityValidatePermission,
  catalogLocationAnalyzePermission,
  catalogLocationCreatePermission,
  catalogLocationDeletePermission,
} from '@backstage/plugin-catalog-common/alpha';
import permissionBackend from '@backstage/plugin-permission-backend';
import {
  AuthorizeResult,
  ResourcePermission,
} from '@backstage/plugin-permission-common';
import { templateDryRunPermission } from '@backstage/plugin-scaffolder-common/alpha';
import searchBackend from '@backstage/plugin-search-backend';
import searchCatalogModule from '@backstage/plugin-search-backend-module-catalog';
import mediaModule from '@beverts312/backstage-plugin-catalog-backend-module-media';
import {
  mediaAssetAccessUpdatePermission,
  mediaAssetImportPermission,
  mediaAssetUpdatePermission,
  mediaCollectionCreatePermission,
  mediaPermissions,
} from '@beverts312/backstage-plugin-media-common';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import { AppPermissionPolicy } from './AppPermissionPolicy';
import { httpAuth } from './__testUtils__/httpAuth';
import appPolicy from './index';

const MEDIA_ADMIN = 'user:default/media-admin';
const PEOPLE_ADMIN = 'user:default/people-admin';
const PEOPLE_READER = 'user:default/people-reader';
const BOTH = 'user:default/both';
const OWNER = 'user:default/owner';
const ADMIN = 'user:default/admin';
const EDITOR = 'user:default/editor';
const READER = 'user:default/reader';
const OTHER = 'user:default/other';

const config = {
  media: { admins: [MEDIA_ADMIN, BOTH] },
  people: { admins: [PEOPLE_ADMIN, BOTH], readers: [PEOPLE_READER] },
};

describe('media rules without a backend', () => {
  const decide = async (
    permission: { name: string },
    user: string | undefined,
    data: object = config,
  ) => {
    const policy = new AppPermissionPolicy(
      new ConfigReader(data),
      mockServices.userInfo(),
    );
    const { result } = await policy.handle(
      { permission: permission as any },
      user
        ? {
            credentials: mockCredentials.user(user),
            info: { userEntityRef: user, ownershipEntityRefs: [user] },
          }
        : undefined,
    );
    return result;
  };

  it.each(mediaPermissions.map(p => [p.name, p] as const))(
    'decide about %s for each asset, except for media.admins',
    async (_, permission) => {
      expect(await decide(permission, MEDIA_ADMIN)).toBe('ALLOW');
      expect(await decide(permission, PEOPLE_ADMIN)).toBe('CONDITIONAL');
      expect(await decide(permission, OTHER)).toBe('CONDITIONAL');
      expect(await decide(permission, MEDIA_ADMIN, {})).toBe('CONDITIONAL');
      expect(await decide(permission, undefined)).toBe('DENY');
    },
  );

  it('allow imports to those who can read every bucket', async () => {
    const data = { ...config, global: { storage: { admin: [OTHER] } } };
    const permission = mediaAssetImportPermission;
    expect(await decide(permission, OTHER, data)).toBe('ALLOW');
    for (const user of [OWNER, PEOPLE_ADMIN, undefined]) {
      expect(await decide(permission, user, data)).toBe('DENY');
    }
    expect(await decide(permission, OTHER)).toBe('DENY');
  });

  it('allow those who may import, and media admins, to create collections', async () => {
    const data = { ...config, global: { storage: { admin: [OTHER] } } };
    for (const [user, result] of [
      [OTHER, 'ALLOW'],
      [MEDIA_ADMIN, 'ALLOW'],
      [OWNER, 'DENY'],
      [PEOPLE_ADMIN, 'DENY'],
      [undefined, 'DENY'],
    ]) {
      expect(await decide(mediaCollectionCreatePermission, user, data)).toBe(
        result,
      );
    }
  });

  it('deny media permissions that are not known', async () => {
    expect(await decide({ name: 'media.other' }, OWNER)).toBe('DENY');
  });

  // These can read any file that the backend can, so also a restricted asset's, or
  // remove all entities of a location, so also a restricted asset.
  it.each(
    [
      catalogLocationCreatePermission,
      catalogLocationAnalyzePermission,
      catalogLocationDeletePermission,
      catalogEntityValidatePermission,
      templateDryRunPermission,
    ].map(p => [p.name, p] as const),
  )('need access to all people and media for %s', async (_, permission) => {
    expect(await decide(permission, BOTH)).toBe('ALLOW');
    for (const user of [
      MEDIA_ADMIN,
      PEOPLE_ADMIN,
      PEOPLE_READER,
      OWNER,
      undefined,
    ]) {
      expect(await decide(permission, user)).toBe('DENY');
    }
  });
});

describe('media assets in a real backend', () => {
  const asset = (name: string, access?: object): Entity => ({
    apiVersion: 'media.beverts312.io/v1alpha1',
    kind: 'MediaAsset',
    metadata: { name, title: `Example ${name}` },
    spec: {
      type: 'image',
      owner: OWNER,
      system: 'film',
      files: [
        {
          role: 'original',
          store: 'nas',
          path: `${name}.jpg`,
          mimeType: 'image/jpeg',
        },
      ],
      ...(access ? { access } : {}),
    },
  });
  const collection = (name: string, access?: object): Entity => ({
    apiVersion: 'media.beverts312.io/v1alpha1',
    kind: 'MediaCollection',
    metadata: { name, title: `Example ${name}` },
    spec: { owner: OWNER, ...(access ? { access } : {}) },
  });
  const entities: Entity[] = [
    collection('holiday', { admins: [ADMIN] }),
    // With a name that the tests for hidden assets look for too.
    collection('secret-shoot', {
      readers: [READER],
      editors: [EDITOR],
      admins: [ADMIN],
    }),
    asset('sunrise', { editors: [EDITOR], admins: [ADMIN] }),
    asset('secret', { readers: [READER], editors: [EDITOR], admins: [ADMIN] }),
    {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'System',
      metadata: { name: 'film', title: 'Example film' },
      spec: { owner: OWNER },
    },
    {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'User',
      metadata: { name: 'owner' },
      spec: { profile: { displayName: 'Example Owner' }, memberOf: [] },
    },
    {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'User',
      metadata: { name: 'jane', namespace: 'people' },
      spec: { profile: { displayName: 'Example Jane' }, memberOf: [] },
    },
  ];
  const SECRET = 'mediaasset:default/secret';
  const SUNRISE = 'mediaasset:default/sunrise';

  /** The access table of the epic: who may view, edit and manage each asset. */
  const table: Array<[string, string, string[], string[]]> = [
    // who, user, what they may do with sunrise, and with secret
    ['someone else', OTHER, ['view'], []],
    ['a people reader', PEOPLE_READER, ['view'], []],
    ['a people admin', PEOPLE_ADMIN, ['view'], []],
    ['a reader', READER, ['view'], ['view']],
    ['an editor', EDITOR, ['view', 'edit'], ['view', 'edit']],
    ['an admin', ADMIN, ['view', 'edit', 'manage'], ['view', 'edit', 'manage']],
    [
      'the owner',
      OWNER,
      ['view', 'edit', 'manage'],
      ['view', 'edit', 'manage'],
    ],
    [
      'a media admin',
      MEDIA_ADMIN,
      ['view', 'edit', 'manage'],
      ['view', 'edit', 'manage'],
    ],
  ];
  const mayView = table.filter(([, , , secret]) => secret.includes('view'));
  const mayNotView = table.filter(([, , , secret]) => !secret.includes('view'));

  let dir: string;
  let backend: Awaited<ReturnType<typeof startTestBackend>>;
  // As media-backend will ask whether a user may edit an asset.
  let permissions: PermissionsService;
  const fakeMediaBackend = createBackendPlugin({
    pluginId: 'media',
    register(reg) {
      reg.registerInit({
        deps: { service: coreServices.permissions },
        async init({ service }) {
          permissions = service;
        },
      });
    },
  });

  const as = (user: string) => {
    const send = (method: 'get' | 'post' | 'delete', path: string) =>
      request(backend.server)
        [method](`/api${path}`)
        .set('Authorization', mockCredentials.user.header(user));
    return {
      get: (path: string) => send('get', path),
      delete: (path: string) => send('delete', path),
      post: (path: string, body: object) => send('post', path).send(body),
    };
  };
  const search = async (user: string) =>
    (await as(user).get('/search/query?term=example')).body;
  const may = async (
    user: string,
    permission: ResourcePermission<'catalog-entity'>,
    resourceRef: string,
  ) => {
    const [{ result }] = await permissions.authorize(
      [{ permission, resourceRef }],
      { credentials: mockCredentials.user(user) },
    );
    return result === AuthorizeResult.ALLOW;
  };

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'app-policy-media-'));
    const file = join(dir, 'entities.yaml');
    // JSON is YAML too.
    writeFileSync(file, entities.map(e => JSON.stringify(e)).join('\n---\n'));
    backend = await startTestBackend({
      features: [
        mockServices.rootConfig.factory({
          data: {
            permission: { enabled: true },
            ...config,
            catalog: {
              rules: [
                { allow: ['User', 'System', 'MediaAsset', 'MediaCollection'] },
              ],
              locations: [{ type: 'file', target: file }],
            },
            search: {
              collators: {
                catalog: {
                  schedule: {
                    frequency: { seconds: 1 },
                    timeout: { minutes: 1 },
                    initialDelay: { seconds: 1 },
                  },
                },
              },
            },
          },
        }),
        httpAuth,
        permissionsServiceFactory,
        // The mock scheduler would index entities only once, before they exist.
        schedulerServiceFactory,
        permissionBackend,
        appPolicy,
        catalogBackend,
        mediaModule,
        searchBackend,
        searchCatalogModule,
        fakeMediaBackend,
      ],
    });
    const end = Date.now() + 20_000;
    while ((await search(BOTH)).results?.length !== entities.length) {
      if (Date.now() > end) throw new Error('Timed out');
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  }, 60_000);

  afterAll(async () => {
    await backend?.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it.each(table)('gives %s the right access', async (_, user, ...expected) => {
    for (const [i, name] of ['sunrise', 'secret'].entries()) {
      const ref = `mediaasset:default/${name}`;
      const byName = await as(user).get(
        `/catalog/entities/by-name/mediaasset/default/${name}`,
      );
      const refresh = await as(user).post('/catalog/refresh', {
        entityRef: ref,
      });
      const actual = [
        ...(byName.status === 200 ? ['view'] : []),
        ...((await may(user, mediaAssetUpdatePermission, ref)) ? ['edit'] : []),
        ...((await may(user, mediaAssetAccessUpdatePermission, ref))
          ? ['manage']
          : []),
      ];
      expect([name, actual]).toEqual([name, expected[i]]);
      expect(refresh.status).toBe(expected[i].includes('view') ? 200 : 403);
    }
  });

  it('allows no media permission on other entities', async () => {
    for (const permission of mediaPermissions) {
      expect(await may(OWNER, permission, 'system:default/film')).toBe(false);
    }
  });

  it.each(mayView)('shows a restricted asset to %s', async (_, user) => {
    const { body } = await as(user).get('/catalog/entities');
    expect(JSON.stringify(body)).toContain('secret.jpg');
    expect(JSON.stringify(await search(user))).toContain('Example secret');
  });

  it.each(mayNotView)(
    'hides a restricted asset from %s in every way to read the catalog',
    async (_, user) => {
      const byName = '/catalog/entities/by-name/mediaasset/default';
      const hidden = await as(user).get(`${byName}/secret`);
      const missing = await as(user).get(`${byName}/nothing`);
      expect(hidden.status).toBe(404);
      // The same as for an asset that doesn't exist, except for its name.
      expect(hidden.body.error.message).toBe(
        missing.body.error.message.replace('nothing', 'secret'),
      );

      const { uid } = (await as(OWNER).get(`${byName}/secret`)).body.metadata;
      const responses = await Promise.all([
        as(user).get('/catalog/entities'),
        as(user).get(`/catalog/entities?filter=spec.access.readers=${READER}`),
        as(user).get(`/catalog/entities/by-uid/${uid}`),
        as(user).get('/catalog/entities/by-query?fullTextFilterTerm=secret'),
        as(user).get(`${byName}/secret/ancestry`),
        as(user).get(
          '/catalog/entity-facets?facet=metadata.name&facet=metadata.title&facet=spec.access.readers',
        ),
        as(user).post('/catalog/entities/by-refs', { entityRefs: [SECRET] }),
        // The graph starts from these, and follows their relations.
        as(user).get('/catalog/entities/by-name/system/default/film'),
        as(user).get('/catalog/entities/by-name/user/default/owner'),
      ]);
      for (const { body } of responses) {
        // Errors repeat the request.
        expect(JSON.stringify({ ...body, request: undefined })).not.toMatch(
          /secret|user:default\/reader/,
        );
      }
      const ancestry = await as(user).get(`${byName}/nothing/ancestry`);
      expect(responses[4].status).toBe(ancestry.status);
      expect(responses[4].body.error).toEqual(ancestry.body.error);
      expect(responses[3].body.totalItems).toBe(0);
      expect(responses[6].body.items).toEqual([null]);
      // The one that everyone may view is there, and so are its relations.
      expect(JSON.stringify(responses[0].body)).toContain('sunrise.jpg');
      expect(JSON.stringify(responses[7].body.relations)).toContain(SUNRISE);

      const found = await search(user);
      expect(JSON.stringify(found)).not.toMatch(/secret/i);
      expect(JSON.stringify(found)).toContain('Example sunrise');
    },
  );

  it.each(table)('gives %s the right access to collections', async (...row) => {
    const [, user, , secret] = row;
    const byName = '/catalog/entities/by-name/mediacollection/default';
    expect((await as(user).get(`${byName}/holiday`)).status).toBe(200);
    const isVisible = secret.includes('view');
    const { status } = await as(user).get(`${byName}/secret-shoot`);
    expect(status).toBe(isVisible ? 200 : 404);

    const facets = await as(user).get(
      '/catalog/entity-facets?facet=metadata.name&filter=kind=mediacollection',
    );
    expect(
      facets.body.facets['metadata.name'].map((f: any) => f.value).sort(),
    ).toEqual(['holiday', ...(isVisible ? ['secret-shoot'] : [])]);
    const found = JSON.stringify(await search(user));
    expect(found).toContain('Example holiday');
    expect(found.includes('Example secret-shoot')).toBe(isVisible);
  });

  it('shows no collection to someone who is not signed in', async () => {
    const { status, text } = await request(backend.server)
      .get('/api/catalog/entities?filter=kind=mediacollection')
      .set('Authorization', mockCredentials.none.header());
    expect(status).toBe(401);
    expect(text).not.toContain('holiday');
  });

  it('hides a restricted asset in the actions for AI agents', async () => {
    const invoke = (user: string) =>
      request(backend.server)
        .post(
          '/api/catalog/.backstage/actions/v1/actions/catalog%3Aquery-catalog-entities/invoke',
        )
        .set(
          'Authorization',
          mockCredentials.service.header({
            onBehalfOf: mockCredentials.user(user),
            targetPluginId: 'catalog',
          }),
        )
        .send({ query: { kind: 'MediaAsset' } });
    const [forReader, forOther] = [await invoke(READER), await invoke(OTHER)];
    expect(forReader.text).toContain('secret.jpg');
    expect(forOther.status).toBe(200);
    expect(forOther.text).toContain('sunrise.jpg');
    expect(forOther.text).not.toContain('secret');
  });

  it('gives media admins no access to people', async () => {
    const jane = '/catalog/entities/by-name/user/people/jane';
    expect((await as(MEDIA_ADMIN).get(jane)).status).toBe(404);
    expect((await as(PEOPLE_ADMIN).get(jane)).status).toBe(200);
    expect((await as(PEOPLE_READER).get(jane)).status).toBe(200);
  });

  it('lets only admins and the owner delete an asset', async () => {
    const { body } = await as(OWNER).get(
      '/catalog/entities/by-name/mediaasset/default/sunrise',
    );
    const remove = (user: string) =>
      as(user).delete(`/catalog/entities/by-uid/${body.metadata.uid}`);
    for (const user of [OTHER, PEOPLE_ADMIN, READER, EDITOR]) {
      expect((await remove(user)).status).toBe(403);
    }
    expect((await remove(ADMIN)).status).toBe(204);
  });

  it('lets only admins, the owner and media admins delete a collection', async () => {
    const byName = '/catalog/entities/by-name/mediacollection/default';
    const remove = async (user: string, name: string) => {
      const { body } = await as(OWNER).get(`${byName}/${name}`);
      return as(user).delete(`/catalog/entities/by-uid/${body.metadata.uid}`);
    };
    for (const user of [OTHER, PEOPLE_ADMIN, READER, EDITOR]) {
      expect((await remove(user, 'secret-shoot')).status).toBe(403);
    }
    for (const user of [OWNER, ADMIN, MEDIA_ADMIN]) {
      expect(
        await may(
          user,
          catalogEntityDeletePermission,
          'mediacollection:default/secret-shoot',
        ),
      ).toBe(true);
    }
    expect((await remove(ADMIN, 'secret-shoot')).status).toBe(204);
  });
});
