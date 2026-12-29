import { ConfigReader } from '@backstage/config';
import { MediaFile } from '@beverts312/backstage-plugin-media-common';
import { TemporalClientService } from '@beverts312/backstage-plugin-temporal-node';
import { MediaDeriver, getMediaScanId } from './MediaDeriver';
import { MediaStoresService } from './types';

const create = (scan: object, rest: object = {}) =>
  new MediaDeriver({
    config: new ConfigReader({
      temporal: { connections: [{ name: 'local', address: 'x:1' }] },
      media: {
        ingest: [
          { id: 'nas', store: 'nas', path: '/in/', layout: 'folder', ...scan },
        ],
      },
      ...rest,
    }),
    temporal: {} as TemporalClientService,
    stores: {
      listScans: async () => ({ scans: [], isComplete: true }),
    } as unknown as MediaStoresService,
  });
const file = (role: string, path: string, mimeType: string) =>
  ({ role, path, mimeType, store: 'nas' } as MediaFile);
const both = { derive: { thumbnail: true, proxy: true } };

describe('MediaDeriver', () => {
  it.each([
    ['folder', 'in/a/clip.mov', 'in/a/proxy.mp4', 'in/a/thumb.jpg'],
    [
      'folder',
      'in/a/originals/clip.mov',
      'in/a/originals/proxy.mp4',
      'in/a/originals/thumb.jpg',
    ],
    ['flat', 'in/my.day.mov', 'in/my.day.proxy.mp4', 'in/my.day.thumb.jpg'],
    [
      'flat',
      'in/beach.master.4k.mov',
      'in/beach.proxy.mp4',
      'in/beach.thumb.jpg',
    ],
  ])(
    'puts files where the scan finds them: %s %s',
    async (layout, path, p, t) => {
      const deriver = create({ layout, ...both });
      expect(
        await deriver.plan('nas', {
          type: 'video',
          files: [file('original', path, 'video/quicktime')],
        }),
      ).toMatchObject({ proxy: p, thumbnail: t, source: { path } });
    },
  );

  it('only makes what is switched on, missing and possible', async () => {
    const plan = async (type: any, files: MediaFile[], scan: object = both) => {
      const { proxy, thumbnail } = (await await create(scan).plan('nas', {
        type,
        files,
      }))!;
      return { proxy, thumbnail };
    };
    const video = file('original', 'in/a/clip.mov', 'video/quicktime');
    expect(
      await plan('video', [video], { derive: { thumbnail: true } }),
    ).toEqual({
      thumbnail: 'in/a/thumb.jpg',
    });
    expect(
      await plan('video', [video, file('proxy', 'in/a/x.mp4', 'video/mp4')]),
    ).toEqual({ thumbnail: 'in/a/thumb.jpg' });
    expect(
      await plan('audio', [file('original', 'in/a/song.wav', 'audio/wav')]),
    ).toEqual({ proxy: 'in/a/proxy.m4a' });
    expect(
      await plan('image', [file('original', 'in/a/x.png', 'image/png')]),
    ).toEqual({ thumbnail: 'in/a/thumb.jpg' });
  });

  it('is off without derive, and for files outside the scan', async () => {
    const files = [file('original', 'in/a/clip.mov', 'video/quicktime')];
    const spec = { type: 'video' as const, files };
    expect(await create({}).plan('nas', spec)).toBeUndefined();
    expect(await create({ derive: {} }).plan('nas', spec)).toBeUndefined();
    const deriver = create(both);
    expect(await deriver.plan(undefined, spec)).toBeUndefined();
    expect(await deriver.plan('other', spec)).toBeUndefined();
    for (const change of [
      { path: 'elsewhere/clip.mov' },
      { path: 'inner/clip.mov' },
      { store: 'cloud' },
      { mimeType: 'image/svg+xml' },
    ]) {
      expect(
        await deriver.plan('nas', {
          ...spec,
          files: [{ ...files[0], ...change }],
        }),
      ).toBeUndefined();
    }
  });

  it('has files made for a bucket in the catalog, and says where it is', async () => {
    const config = { id: 'raw', store: 'raw', layout: 'folder', ...both };
    const bucketScan = { entityRef: 'resource:default/raw', storeId: 'x' };
    const target = { vendor: 'google' as const, bucket: 'acme-raw' };
    const start = jest.fn();
    const deriver = new MediaDeriver({
      config: new ConfigReader({}),
      temporal: {
        getClient: async () => ({
          withDeadline: (_: unknown, fn: () => unknown) => fn(),
          workflow: { start },
        }),
      } as unknown as TemporalClientService,
      stores: {
        store: async () => ({ target }),
        listScans: async () => ({
          scans: [
            { ...bucketScan, config },
            // The catalog module says what is wrong with this one.
            {
              ...bucketScan,
              config: { ...config, id: 'bad', derive: { x: true } },
            },
          ],
          isComplete: true,
        }),
      } as unknown as MediaStoresService,
    });
    const original = {
      ...file('original', 'a/clip.mov', 'video/quicktime'),
      store: 'raw',
    };
    const spec = { type: 'video' as const, files: [original] };
    const plan = (await deriver.plan('raw', spec))!;
    expect(plan.proxy).toBe('a/proxy.mp4');
    await deriver.start(plan, 'v1');
    expect(start.mock.calls[0][1].args[0]).toMatchObject({
      store: 'raw',
      target,
    });
    expect(await deriver.plan('bad', spec)).toBeUndefined();
  });

  it('refuses a wrong config', () => {
    expect(() => create({ derive: { proxies: true } })).toThrow(
      "'proxies' is not one of thumbnail, proxy",
    );
    expect(() => create(both, { temporal: {} })).toThrow(
      'derive needs a cluster in temporal.connections',
    );
    expect(() => create({}, { temporal: {} })).not.toThrow();
  });

  it('knows which scan an asset is from', () => {
    const id = (annotations: Record<string, string>) =>
      getMediaScanId({
        apiVersion: 'x',
        kind: 'MediaAsset',
        metadata: { name: 'x', annotations },
      });
    expect(id({ 'media.beverts312.io/scan': 'nas/a b' })).toBe('nas');
    expect(
      id({
        'backstage.io/managed-by-origin-location': 'media-ingest:my-nas/a',
      }),
    ).toBe('my-nas');
    expect(
      id({ 'backstage.io/managed-by-origin-location': 'url:https://x/a' }),
    ).toBeUndefined();
  });
});
