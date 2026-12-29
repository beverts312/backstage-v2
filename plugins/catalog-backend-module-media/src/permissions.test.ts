import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import { createCatalogConditionalDecision } from '@backstage/plugin-catalog-backend/alpha';
import { catalogEntityReadPermission } from '@backstage/plugin-catalog-common/alpha';
import {
  AuthorizeResult,
  PolicyDecision,
} from '@backstage/plugin-permission-common';
import {
  MEDIA_ACCESS_ROLES,
  MediaAccessRole,
} from '@beverts312/backstage-plugin-media-common';
import request from 'supertest';
import { testEntities } from './__testUtils__/testEntities';
import { catalogModuleMedia } from './module';
import { hasMediaRole, mediaConditions } from './permissions';

const asset = (name: string, access?: object): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: {
    name,
    annotations: {
      'backstage.io/managed-by-location': 'test:x',
      'backstage.io/managed-by-origin-location': 'test:x',
    },
  },
  spec: {
    type: 'image',
    owner: 'Owners',
    files: [
      { role: 'original', store: 'nas', path: 'a.jpg', mimeType: 'image/jpeg' },
    ],
    ...(access ? { access } : {}),
  },
});

const lists = {
  readers: ['User:Reader', 'group:family'],
  editors: ['user:editor'],
  admins: ['user:admin'],
};
const assets = [
  asset('open'),
  asset('managed', { editors: lists.editors, admins: lists.admins }),
  asset('restricted', { readers: lists.readers }),
  asset('full', lists),
];
const ALL = ['full', 'managed', 'open', 'restricted'];
const OPEN = ['managed', 'open'];

/** Who, and the assets for which they are a reader, an editor and an admin. */
const cases: Array<[string, string[], string[], string[], string[]]> = [
  ['nobody', [], OPEN, [], []],
  ['someone else', ['user:default/other'], OPEN, [], []],
  ['a reader', ['user:default/reader'], ALL, [], []],
  [
    'a member of a group of readers',
    ['user:default/x', 'group:default/family'],
    ALL,
    [],
    [],
  ],
  [
    'an editor',
    ['user:default/editor'],
    ['full', 'managed', 'open'],
    ['full', 'managed'],
    [],
  ],
  [
    'an admin',
    ['user:default/admin'],
    ['full', 'managed', 'open'],
    ['full', 'managed'],
    ['full', 'managed'],
  ],
  ['the owner', ['group:default/owners'], ALL, ALL, ALL],
  ['the owner in upper case', ['GROUP:Default/Owners'], ALL, ALL, ALL],
  ['a namesake elsewhere', ['user:contacts/reader'], OPEN, [], []],
  ['a group named as a reader', ['group:default/reader'], OPEN, [], []],
];

describe('hasMediaRole', () => {
  let decision: PolicyDecision = { result: AuthorizeResult.ALLOW };
  let backend: Awaited<ReturnType<typeof startTestBackend>>;
  let stored: Entity[];
  const list = async (): Promise<Entity[]> =>
    (await request(backend.server).get('/api/catalog/entities')).body;

  beforeAll(async () => {
    backend = await startTestBackend({
      features: [
        catalogPlugin,
        mockServices.rootConfig.factory({ data: {} }),
        mockServices.permissions.mock({
          authorize: async requests =>
            requests.map(() => ({ result: AuthorizeResult.ALLOW })),
          authorizeConditional: async requests =>
            requests.map(() => decision as any),
        }).factory,
        catalogModuleMedia,
        testEntities(assets),
      ],
    });
    const deadline = Date.now() + 20_000;
    do {
      await new Promise(done => setTimeout(done, 100));
      stored = await list();
    } while (stored.length < assets.length && Date.now() < deadline);
    if (stored.length !== assets.length) {
      throw new Error('Timed out');
    }
  }, 30_000);
  afterAll(() => backend?.stop());

  describe.each(cases)('for %s', (_, claims, ...expected) => {
    it.each(MEDIA_ACCESS_ROLES.map((role, i) => [role, expected[i]] as const))(
      'gives the same as a %s in memory and in the database',
      async (role: MediaAccessRole, names) => {
        const namesOf = (entities: Entity[]) =>
          entities.map(e => e.metadata.name).sort();
        const params = { role, claims };
        expect(
          namesOf(stored.filter(e => hasMediaRole.apply(e, params))),
        ).toEqual(names);

        decision = createCatalogConditionalDecision(
          catalogEntityReadPermission,
          mediaConditions.hasMediaRole(params),
        );
        expect(namesOf(await list())).toEqual(names);
      },
    );
  });
});
