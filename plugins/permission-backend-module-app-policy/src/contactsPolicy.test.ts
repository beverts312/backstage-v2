import {
  HttpAuthService,
  coreServices,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import { permissionsServiceFactory } from '@backstage/backend-defaults/permissions';
import { schedulerServiceFactory } from '@backstage/backend-defaults/scheduler';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import catalogBackend from '@backstage/plugin-catalog-backend';
import { catalogPermissions } from '@backstage/plugin-catalog-common/alpha';
import permissionBackend from '@backstage/plugin-permission-backend';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import scaffolderBackend from '@backstage/plugin-scaffolder-backend';
import { scaffolderPermissions } from '@backstage/plugin-scaffolder-common/alpha';
import searchBackend from '@backstage/plugin-search-backend';
import searchCatalogModule from '@backstage/plugin-search-backend-module-catalog';
import { contactsPermissions } from '@beverts312/backstage-plugin-contacts-common';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import appPolicy from './index';
import { AppPermissionPolicy } from './AppPermissionPolicy';

const ADMIN = 'user:default/admin';
const READER = 'user:default/reader';
const OTHER = 'user:default/other';
const CONTACT = 'user:contacts/jane-example';

/**
 * The mock auth, except that a user always has a plugin acting for them, as with
 * real auth when one plugin calls another. The permission backend only gives
 * conditional decisions to plugins. See also packages/dev-backend/src/httpAuth.ts.
 */
const httpAuth = createServiceFactory({
  service: coreServices.httpAuth,
  deps: { plugin: coreServices.pluginMetadata },
  factory({ plugin }): HttpAuthService {
    const mock = mockServices.httpAuth({ pluginId: plugin.getId() });
    return {
      async credentials(req, options) {
        const credentials: any = await mock.credentials(req, options);
        const { principal } = credentials;
        return principal.type === 'user'
          ? mockCredentials.user(principal.userEntityRef, {
              actor: { subject: 'plugin:test' },
            })
          : credentials;
      },
      issueUserCookie: (res, options) => mock.issueUserCookie(res, options),
    };
  },
});

const contacts = { admins: [ADMIN], readers: [READER] };

describe('contacts rules', () => {
  const decide = async (
    permission: { name: string },
    user: string | undefined,
    config: object = { contacts },
  ) => {
    const policy = new AppPermissionPolicy(
      new ConfigReader(config),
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
  const namesWith = async (
    permissions: Array<{ name: string }>,
    result: AuthorizeResult,
    ...args: [string | undefined, object?]
  ) => {
    const results = await Promise.all(permissions.map(p => decide(p, ...args)));
    return permissions
      .filter((_, i) => results[i] === result)
      .map(({ name }) => name)
      .sort();
  };

  it('lets admins do anything', async () => {
    const all = [...catalogPermissions, ...scaffolderPermissions];
    await expect(
      namesWith(all, AuthorizeResult.ALLOW, ADMIN),
    ).resolves.toHaveLength(all.length);
  });

  it('limits readers only for changes to entities', async () => {
    const all = [...catalogPermissions, ...scaffolderPermissions];
    await expect(namesWith(all, AuthorizeResult.DENY, READER)).resolves.toEqual(
      [],
    );
    await expect(
      namesWith(all, AuthorizeResult.CONDITIONAL, READER),
    ).resolves.toEqual(['catalog.entity.delete', 'catalog.entity.refresh']);
  });

  it.each([
    ['others', OTHER, { contacts }],
    ['requests without a user', undefined, { contacts }],
    ['everyone without config', ADMIN, {}],
  ])('hides contacts from %s', async (_, user, config) => {
    await expect(
      namesWith(catalogPermissions, AuthorizeResult.CONDITIONAL, user, config),
    ).resolves.toEqual([
      'catalog.entity.delete',
      'catalog.entity.read',
      'catalog.entity.refresh',
    ]);
    // What makes the backend read a URL, and what isn't known to be safe.
    await expect(
      namesWith(catalogPermissions, AuthorizeResult.ALLOW, user, config),
    ).resolves.toEqual([
      'catalog.entity.create',
      'catalog.location.delete',
      'catalog.location.read',
    ]);
    await expect(
      namesWith(scaffolderPermissions, AuthorizeResult.DENY, user, config),
    ).resolves.toEqual(['scaffolder.template.dry-run']);
  });

  it('lets only admins use the permissions of the contacts plugin', async () => {
    const all = contactsPermissions.length;
    await expect(
      namesWith(contactsPermissions, AuthorizeResult.ALLOW, ADMIN),
    ).resolves.toHaveLength(all);
    for (const user of [READER, OTHER, undefined]) {
      await expect(
        namesWith(contactsPermissions, AuthorizeResult.DENY, user),
      ).resolves.toHaveLength(all);
    }
  });
});

describe('contacts in a real backend', () => {
  const SECRET = 'jane@example.com';
  const entities: Entity[] = [
    {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'User',
      metadata: { namespace: 'contacts', name: 'jane-example' },
      spec: {
        profile: { displayName: 'Jane Example', email: SECRET },
        memberOf: [],
      },
    },
    {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'User',
      metadata: { name: 'other' },
      spec: { profile: { displayName: 'Example Other' }, memberOf: [] },
    },
    {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: { name: 'example-app' },
      spec: { type: 'service', lifecycle: 'production', owner: 'user:other' },
    },
  ];

  let dir: string;
  // In the place of the private catalog repo, which only the backend can read.
  let repo: Server;
  let fileUrl: string;
  let fileReads = 0;
  let backend: Awaited<ReturnType<typeof startTestBackend>>;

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
  const waitFor = async (check: () => Promise<boolean>) => {
    const end = Date.now() + 20_000;
    while (!(await check())) {
      if (Date.now() > end) throw new Error('Timed out');
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  };
  const search = async (user: string) => {
    const { body } = await as(user).get('/search/query?term=example');
    return body;
  };

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'app-policy-'));
    const file = join(dir, 'entities.yaml');
    // JSON is YAML too.
    writeFileSync(file, entities.map(e => JSON.stringify(e)).join('\n---\n'));

    repo = createServer((_, res) => {
      fileReads++;
      res.end(JSON.stringify(entities[0]));
    });
    await new Promise<void>(resolve => {
      repo.listen(0, '127.0.0.1', resolve);
    });
    const host = `127.0.0.1:${(repo.address() as AddressInfo).port}`;
    fileUrl = `http://${host}/contacts/jane-example.yaml`;

    backend = await startTestBackend({
      features: [
        mockServices.rootConfig.factory({
          data: {
            backend: { reading: { allow: [{ host }] } },
            permission: { enabled: true },
            contacts,
            catalog: {
              rules: [{ allow: ['User', 'Component'] }],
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
        searchBackend,
        searchCatalogModule,
        scaffolderBackend,
      ],
    });
    await waitFor(async () => (await search(ADMIN)).results?.length === 3);
  }, 60_000);

  afterAll(async () => {
    await backend?.stop();
    await new Promise(resolve => repo?.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  });

  it('shows contacts to admins and readers', async () => {
    for (const user of [ADMIN, READER]) {
      const byName = await as(user).get(
        '/catalog/entities/by-name/user/contacts/jane-example',
      );
      expect(byName.status).toBe(200);
      expect(byName.body.spec.profile.email).toBe(SECRET);
      const { body } = await as(user).get('/catalog/entities');
      expect(body.length).toBeGreaterThanOrEqual(3);
      expect(JSON.stringify(await search(user))).toContain(SECRET);
    }
  });

  it('hides contacts from others in every way to read the catalog', async () => {
    const byName = '/catalog/entities/by-name/user/contacts';
    const hidden = await as(OTHER).get(`${byName}/jane-example`);
    const missing = await as(OTHER).get(`${byName}/nobody`);
    expect(hidden.status).toBe(404);
    // The same as for a contact that doesn't exist, except for its name.
    expect(hidden.body.error.message).toBe(
      missing.body.error.message.replace('nobody', 'jane-example'),
    );

    const uid = (await as(ADMIN).get(`${byName}/jane-example`)).body.metadata
      .uid;
    const responses = await Promise.all([
      as(OTHER).get('/catalog/entities'),
      as(OTHER).get('/catalog/entities?filter=metadata.namespace=contacts'),
      as(OTHER).get(`/catalog/entities/by-uid/${uid}`),
      as(OTHER).get('/catalog/entities/by-query?fullTextFilterTerm=jane'),
      as(OTHER).get(`${byName}/jane-example/ancestry`),
      as(OTHER).get(
        '/catalog/entity-facets?facet=metadata.namespace&facet=metadata.name&facet=spec.profile.email',
      ),
      as(OTHER).post('/catalog/entities/by-refs', { entityRefs: [CONTACT] }),
    ]);
    for (const { body } of responses) {
      // Errors repeat the request.
      expect(JSON.stringify({ ...body, request: undefined })).not.toMatch(
        /jane|contacts/i,
      );
    }
    const ancestry = await as(OTHER).get(`${byName}/nobody/ancestry`);
    expect(responses[4].status).toBe(ancestry.status);
    expect(responses[4].body.error).toEqual(ancestry.body.error);
    expect(responses[3].body.totalItems).toBe(0);
    expect(responses[6].body.items).toEqual([null]);
  });

  it('hides contacts from others in search', async () => {
    const found = await search(OTHER);
    expect(found.results.map((r: any) => r.document.location).sort()).toEqual([
      '/catalog/default/component/example-app',
      '/catalog/default/user/other',
    ]);
    expect(JSON.stringify(found)).not.toMatch(/jane/i);
    expect(found.numberOfResults ?? 2).toBe(2);
  });

  it('hides contacts from others in the actions for AI agents', async () => {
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
        .send({ query: { kind: 'User' } });
    const [forReader, forOther] = [await invoke(READER), await invoke(OTHER)];
    expect(forReader.status).toBe(200);
    expect(forReader.text).toContain(SECRET);
    expect(forOther.status).toBe(200);
    expect(forOther.text).toContain('Example Other');
    expect(forOther.text).not.toMatch(/jane/i);
  });

  it('lets only admins refresh and delete contacts, and anyone other entities', async () => {
    const refresh = (user: string, entityRef: string) =>
      as(user).post('/catalog/refresh', { entityRef });
    expect((await refresh(OTHER, CONTACT)).status).toBe(403);
    expect((await refresh(READER, CONTACT)).status).toBe(403);
    expect((await refresh(ADMIN, CONTACT)).status).toBe(200);
    const app = 'component:default/example-app';
    expect((await refresh(OTHER, app)).status).toBe(200);
    expect((await refresh(READER, app)).status).toBe(200);

    const { body } = await as(ADMIN).get(
      '/catalog/entities/by-name/user/contacts/jane-example',
    );
    for (const user of [OTHER, READER]) {
      const path = `/catalog/entities/by-uid/${body.metadata.uid}`;
      expect((await as(user).delete(path)).status).toBe(403);
    }
  });

  describe('files that only the backend can read', () => {
    const dryRun = () => ({
      template: {
        apiVersion: 'scaffolder.backstage.io/v1beta3',
        kind: 'Template',
        metadata: { name: 'read-a-contact' },
        spec: {
          type: 'service',
          steps: [
            {
              id: 'fetch',
              action: 'fetch:plain:file',
              input: { url: fileUrl, targetPath: 'found.yaml' },
            },
          ],
        },
      },
      values: {},
      directoryContents: [],
    });
    const attempts = {
      'registering a location': () => [
        '/catalog/locations?dryRun=true',
        { type: 'url', target: fileUrl },
      ],
      'analyzing a location': () => [
        '/catalog/analyze-location',
        { location: { type: 'url', target: fileUrl } },
      ],
      'validating an entity': () => [
        '/catalog/validate-entity',
        {
          location: `url:${fileUrl}`,
          entity: {
            ...entities[2],
            spec: { ...entities[2].spec, owner: { $text: fileUrl } },
          },
        },
      ],
      'a dry run of a template': () => ['/scaffolder/v2/dry-run', dryRun()],
    } as Record<string, () => [string, object]>;

    it.each(Object.keys(attempts))('are not read by %s', async name => {
      const [path, body] = attempts[name]();
      fileReads = 0;
      expect((await as(OTHER).post(path, body)).status).toBe(403);
      expect(fileReads).toBe(0);
      // With access it is read, so it is the policy that stops it.
      expect((await as(READER).post(path, body)).status).not.toBe(403);
      // Analyzing only reads files with a module for their host, such as GitHub's.
      expect(fileReads > 0).toBe(name !== 'analyzing a location');
    });

    it('would be in the result of a dry run', async () => {
      const { body } = await as(READER).post(
        '/scaffolder/v2/dry-run',
        dryRun(),
      );
      const file = body.directoryContents.find(
        (item: any) => item.path === 'found.yaml',
      );
      expect(Buffer.from(file.base64Content, 'base64').toString()).toContain(
        SECRET,
      );
    });
  });
});
