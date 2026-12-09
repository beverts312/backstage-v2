import { mockServices } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { NotFoundError } from '@backstage/errors';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { PagesStore } from './database/PagesStore';
import {
  DEFAULT_ENTITY_OWNERS_SCHEDULE,
  EntityOwners,
  ownersOfEntity,
  readEntityOwnersSchedule,
} from './entityOwners';

function component(name: string, owners: string[]): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: { name, namespace: 'default' },
    spec: { type: 'service', owner: owners[0] },
    relations: [
      ...owners.map(targetRef => ({ type: 'ownedBy', targetRef })),
      { type: 'partOf', targetRef: 'system:default/payments' },
    ],
  };
}

function fakeStore(pages: Array<{ pageId: string; entityRef: string }>) {
  const owners = new Map<string, string[]>();
  const store = {
    listEntityPages: jest.fn(async () => pages),
    setEntityOwnerRefs: jest.fn(async (pageId: string, refs: string[]) => {
      if (pageId === 'deleted') {
        throw new NotFoundError('gone');
      }
      owners.set(pageId, refs);
    }),
  };
  return { store: store as unknown as PagesStore, owners };
}

describe('ownersOfEntity', () => {
  it('reads ownedBy relations, deduplicated and lower-cased', () => {
    expect(
      ownersOfEntity(
        component('a', [
          'group:default/Team-B',
          'group:default/team-a',
          'group:default/team-b',
        ]),
      ),
    ).toEqual(['group:default/team-a', 'group:default/team-b']);
    expect(
      ownersOfEntity({ ...component('a', []), relations: undefined }),
    ).toEqual([]);
  });
});

describe('EntityOwners', () => {
  const catalog = catalogServiceMock({
    entities: [
      component('payments', ['group:default/team-a']),
      component('billing', ['group:default/team-b', 'user:default/alice']),
    ],
  });

  it('looks up the owners of an entity', async () => {
    const { store } = fakeStore([]);
    const owners = new EntityOwners({
      store,
      catalog,
      auth: mockServices.auth(),
      logger: mockServices.logger.mock(),
    });
    await expect(owners.lookup('component:default/payments')).resolves.toEqual([
      'group:default/team-a',
    ]);
    await expect(
      owners.lookup('component:default/missing'),
    ).resolves.toBeUndefined();
  });

  it('refreshes the owners of every entity page', async () => {
    const { store, owners } = fakeStore([
      { pageId: 'p1', entityRef: 'component:default/payments' },
      { pageId: 'p2', entityRef: 'component:default/billing' },
      { pageId: 'p3', entityRef: 'component:default/payments' },
      { pageId: 'p4', entityRef: 'component:default/missing' },
      { pageId: 'deleted', entityRef: 'component:default/billing' },
    ]);
    const logger = mockServices.logger.mock();
    await new EntityOwners({
      store,
      catalog,
      auth: mockServices.auth(),
      logger,
    }).refreshAll();

    expect(Object.fromEntries(owners)).toEqual({
      p1: ['group:default/team-a'],
      p2: ['group:default/team-b', 'user:default/alice'],
      p3: ['group:default/team-a'],
      p4: [],
    });
    expect(logger.info).toHaveBeenCalledWith(
      'Refreshed entity owners of 5 pages on 3 entities; 1 entities were not in the catalog',
    );
  });
});

describe('readEntityOwnersSchedule', () => {
  it('defaults, and reads pages.entityOwners.schedule', () => {
    expect(readEntityOwnersSchedule(new ConfigReader({}))).toBe(
      DEFAULT_ENTITY_OWNERS_SCHEDULE,
    );
    expect(
      readEntityOwnersSchedule(
        new ConfigReader({
          pages: {
            entityOwners: {
              schedule: { frequency: { hours: 1 }, timeout: { minutes: 5 } },
            },
          },
        }),
      ),
    ).toEqual({ frequency: { hours: 1 }, timeout: { minutes: 5 } });
    expect(() =>
      readEntityOwnersSchedule(
        new ConfigReader({ pages: { entityOwners: { schedule: {} } } }),
      ),
    ).toThrow(/pages\.entityOwners\.schedule/);
  });
});
