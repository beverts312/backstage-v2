import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { ScmIntegrations } from '@backstage/integration';
import { EntityProviderMutation } from '@backstage/plugin-catalog-node';
import { DefaultEventsService } from '@backstage/plugin-events-node';
import {
  MEDIA_YAML_CHANGED_TOPIC,
  MediaBucketScan,
  MediaDeriver,
  MediaStore,
  MediaStoresService,
  openMediaBucket,
} from '@beverts312/backstage-plugin-media-node';
import { createInMemoryStorageService } from '@beverts312/backstage-plugin-storage-node';
import { BucketScansProvider } from './BucketScansProvider';

const type = { contentType: 'video/mp4' };
const scan = (id: string, rest: object = {}): MediaBucketScan => ({
  entityRef: `resource:default/${id}`,
  storeId: id,
  config: {
    id,
    store: id,
    layout: 'folder',
    defaults: { owner: 'group:default/studio' },
    ...rest,
  },
});

async function setup(ids: string[]) {
  const config = new ConfigReader({});
  const logger = mockServices.logger.mock();
  logger.child.mockReturnValue(logger);
  const storage = createInMemoryStorageService();
  const byName = new Map<string, MediaStore>();
  for (const id of ids) {
    const target = { vendor: 'google' as const, bucket: `acme-${id}` };
    const store = await openMediaBucket(storage, id, target);
    await store.put(`${id}-film/clip.mp4`, Buffer.from('x'), type);
    byName.set(id, store);
  }
  const state = { scans: ids.map(id => scan(id)), isComplete: true };
  const listScans = jest.fn(async () => ({ ...state }));
  const stores: MediaStoresService = {
    store: async name => byName.get(name)!,
    listStores: async () => ids,
    listScans,
  };
  const events = DefaultEventsService.create({ logger }).forPlugin('catalog');
  /** As the catalog, which outlives a provider. */
  const catalog = new Set<string>();
  const mutations: string[] = [];
  const create = async () => {
    const signals: AbortSignal[] = [];
    const provider = new BucketScansProvider({
      config,
      logger,
      stores,
      events,
      integrations: ScmIntegrations.fromConfig(config),
      deriver: new MediaDeriver({ config, stores, temporal: {} as any }),
      scheduler: {
        scheduleTask: async () => {},
        createScheduledTaskRunner: () => ({
          run: async ({ signal }: any) => void signals.push(signal),
        }),
      } as any,
    });
    await provider.connect({
      refresh: async () => {},
      applyMutation: async (mutation: EntityProviderMutation) => {
        mutations.push(mutation.type);
        if (mutation.type === 'full') {
          catalog.clear();
          mutation.entities.forEach(e => catalog.add(e.entity.metadata.name));
        } else {
          mutation.removed.forEach((e: any) =>
            catalog.delete(e.entity.metadata.name),
          );
          mutation.added.forEach(e => catalog.add(e.entity.metadata.name));
        }
      },
    });
    return { provider, signals };
  };
  return {
    byName,
    catalog,
    create,
    events,
    listScans,
    mutations,
    state,
    errors: () => logger.error.mock.calls.map(([message]) => message),
  };
}

const names = (catalog: Set<string>) => [...catalog].sort();

async function until(check: () => void) {
  for (let i = 0; ; i++) {
    try {
      check();
      return;
    } catch (error) {
      if (i === 200) throw error;
      await new Promise(done => setTimeout(done, 10));
    }
  }
}

describe('BucketScansProvider', () => {
  it('starts and stops scans with what is in the catalog', async () => {
    const { catalog, create, state } = await setup(['a', 'b']);
    const { provider, signals } = await create();
    await provider.refresh();
    await until(() => expect(names(catalog)).toEqual(['a-film', 'b-film']));
    await provider.refresh();
    expect(signals).toHaveLength(2);

    state.scans = [scan('a')];
    await provider.refresh();
    expect(names(catalog)).toEqual(['a-film']);
    expect(signals.map(signal => signal.aborted)).toEqual([false, true]);

    // With other settings, it starts again.
    state.scans = [scan('a', { path: 'a-film' })];
    await provider.refresh();
    expect(signals.map(signal => signal.aborted)).toEqual([true, true, false]);
  });

  it('keeps assets while the catalog is down or a bucket has a mistake', async () => {
    const { catalog, create, listScans, state } = await setup(['a', 'b']);
    const { provider } = await create();
    await provider.refresh();
    await until(() => expect(catalog.size).toBe(2));

    listScans.mockRejectedValueOnce(new Error('down'));
    await provider.refresh();
    expect(catalog.size).toBe(2);

    Object.assign(state, { scans: [scan('a')], isComplete: false });
    await provider.refresh();
    expect(names(catalog)).toEqual(['a-film', 'b-film']);

    state.isComplete = true;
    await provider.refresh();
    expect(names(catalog)).toEqual(['a-film']);
  });

  it('removes nothing after a restart until each scan is done', async () => {
    const { byName, catalog, create, mutations } = await setup(['a', 'b']);
    // From before the restart. One of them is gone since.
    ['a-film', 'b-film', 'old-film'].forEach(name => catalog.add(name));
    const list = jest
      .spyOn(byName.get('b')!, 'list')
      .mockRejectedValue(new Error('no access'));
    const { provider } = await create();
    await provider.refresh();
    await until(() => expect(mutations.length).toBeGreaterThan(0));
    expect(new Set(mutations)).toEqual(new Set(['delta']));
    expect(names(catalog)).toEqual(['a-film', 'b-film', 'old-film']);

    list.mockRestore();
    const { provider: next } = await create();
    await next.refresh();
    await until(() => expect(names(catalog)).toEqual(['a-film', 'b-film']));
  });

  it('removes all once no bucket has a scan', async () => {
    const { catalog, create, state } = await setup([]);
    catalog.add('old-film');
    const { provider } = await create();
    state.isComplete = false;
    await provider.refresh();
    expect(catalog.size).toBe(1);
    state.isComplete = true;
    await provider.refresh();
    expect(catalog.size).toBe(0);
  });

  it('reports a wrong scan once, and runs the others', async () => {
    const { catalog, create, state, errors } = await setup(['a', 'b']);
    state.scans[0] = scan('a', { defaults: {} });
    const { provider } = await create();
    await provider.refresh();
    await provider.refresh();
    await until(() => expect(names(catalog)).toEqual(['b-film']));
    expect(errors()).toEqual([
      expect.stringMatching(
        /^The media scan of resource:default\/a doesn't run: Invalid config at spec\.media\.scan\.defaults: owner/,
      ),
    ]);
  });

  it('lets one of two scans have a name', async () => {
    const { byName, catalog, create, errors } = await setup(['a', 'b']);
    await byName.get('b')!.put('a-film/clip.mp4', Buffer.from('y'), type);
    const { provider } = await create();
    await provider.refresh();
    await until(() => expect(errors()).toHaveLength(1));
    expect(errors()[0]).toContain('mediaasset:default/a-film');
    expect(names(catalog)).toEqual(['a-film', 'b-film']);
  });

  it('scans again when Backstage changed the YAML', async () => {
    const { byName, catalog, create, events } = await setup(['a', 'b']);
    const { provider } = await create();
    await provider.refresh();
    await until(() => expect(catalog.size).toBe(2));
    await byName.get('a')!.put('new-film/clip.mp4', Buffer.from('y'), type);
    await events.publish({
      topic: MEDIA_YAML_CHANGED_TOPIC,
      eventPayload: { scanId: 'a', store: 'a', path: 'x', etag: 'x' },
    });
    await until(() => expect(catalog).toContain('new-film'));
  });
});
