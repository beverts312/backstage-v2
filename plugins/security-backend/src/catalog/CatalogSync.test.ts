import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { EntityStore } from '../database/EntityStore';
import { CatalogSync, readCatalogSyncConfig } from './CatalogSync';
import { testEntity } from './testUtils';

const DAY = 24 * 60 * 60 * 1000;

describe('CatalogSync', () => {
  const store = {
    applySnapshot: jest.fn(async () => ({ added: 3, removed: 0 })),
    deleteRemovedBefore: jest.fn(async () => 0),
  };
  beforeEach(() => jest.clearAllMocks());

  const createSync = (catalog: ReturnType<typeof catalogServiceMock>) =>
    new CatalogSync({
      auth: mockServices.auth(),
      catalog,
      entities: store as unknown as EntityStore,
      logger: mockServices.logger.mock(),
      deleteRemovedAfterMs: 30 * DAY,
    });

  it('copies entities of the kinds that can have results', async () => {
    const catalog = catalogServiceMock({
      entities: [
        testEntity('System', 'shop', { hasPart: ['component:default/web'] }),
        testEntity('Component', 'web', { ownedBy: ['group:default/sre'] }),
        testEntity('Resource', 'db'),
        testEntity('Group', 'sre'),
      ],
    });
    await createSync(catalog).refresh();

    expect(store.applySnapshot).toHaveBeenCalledWith({
      startedAt: expect.any(Date),
      entities: expect.arrayContaining([
        { entityRef: 'system:default/shop', ownerRefs: [] },
        {
          entityRef: 'component:default/web',
          ownerRefs: ['group:default/sre'],
        },
        { entityRef: 'resource:default/db', ownerRefs: [] },
      ]),
      members: [
        {
          applicationRef: 'system:default/shop',
          entityRef: 'component:default/web',
        },
      ],
    });
    const [[{ entities }]] = store.applySnapshot.mock.calls as any;
    expect(entities).toHaveLength(3);
    const [[before]] = store.deleteRemovedBefore.mock.calls as any;
    expect(Date.now() - before.getTime()).toBeGreaterThanOrEqual(30 * DAY);
  });

  it('changes nothing if the catalog goes down halfway', async () => {
    const catalog = catalogServiceMock.mock({
      async *streamEntities() {
        yield [testEntity('Component', 'web')];
        throw new Error('catalog is down');
      },
    });
    await expect(createSync(catalog as any).refresh()).rejects.toThrow(
      'catalog is down',
    );
    expect(store.applySnapshot).not.toHaveBeenCalled();
    expect(store.deleteRemovedBefore).not.toHaveBeenCalled();
  });
});

describe('readCatalogSyncConfig', () => {
  it('has defaults', () => {
    expect(readCatalogSyncConfig(new ConfigReader({}))).toEqual({
      schedule: {
        frequency: { minutes: 30 },
        timeout: { minutes: 10 },
        initialDelay: { minutes: 1 },
      },
      deleteRemovedAfterMs: 30 * DAY,
    });
  });

  it('reads security.catalog', () => {
    const config = new ConfigReader({
      security: {
        catalog: {
          schedule: { frequency: { hours: 1 }, timeout: { minutes: 5 } },
          deleteRemovedAfter: { days: 7 },
        },
      },
    });
    expect(readCatalogSyncConfig(config)).toEqual({
      schedule: { frequency: { hours: 1 }, timeout: { minutes: 5 } },
      deleteRemovedAfterMs: 7 * DAY,
    });
  });
});
