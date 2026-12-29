import { ConfigReader } from '@backstage/config';
import { MediaFile } from '@beverts312/backstage-plugin-media-common';
import { TemporalClientService } from '@beverts312/backstage-plugin-temporal-node';
import { MediaDeriver, getMediaScanId } from './MediaDeriver';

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
  ])('puts files where the scan finds them: %s %s', (layout, path, p, t) => {
    const deriver = create({ layout, ...both });
    expect(
      deriver.plan('nas', {
        type: 'video',
        files: [file('original', path, 'video/quicktime')],
      }),
    ).toMatchObject({ proxy: p, thumbnail: t, source: { path } });
  });

  it('only makes what is switched on, missing and possible', () => {
    const plan = (type: any, files: MediaFile[], scan: object = both) => {
      const { proxy, thumbnail } = create(scan).plan('nas', { type, files })!;
      return { proxy, thumbnail };
    };
    const video = file('original', 'in/a/clip.mov', 'video/quicktime');
    expect(plan('video', [video], { derive: { thumbnail: true } })).toEqual({
      thumbnail: 'in/a/thumb.jpg',
    });
    expect(
      plan('video', [video, file('proxy', 'in/a/x.mp4', 'video/mp4')]),
    ).toEqual({ thumbnail: 'in/a/thumb.jpg' });
    expect(
      plan('audio', [file('original', 'in/a/song.wav', 'audio/wav')]),
    ).toEqual({ proxy: 'in/a/proxy.m4a' });
    expect(
      plan('image', [file('original', 'in/a/x.png', 'image/png')]),
    ).toEqual({ thumbnail: 'in/a/thumb.jpg' });
  });

  it('is off without derive, and for files outside the scan', () => {
    const files = [file('original', 'in/a/clip.mov', 'video/quicktime')];
    const spec = { type: 'video' as const, files };
    expect(create({}).plan('nas', spec)).toBeUndefined();
    expect(create({ derive: {} }).plan('nas', spec)).toBeUndefined();
    const deriver = create(both);
    expect(deriver.plan(undefined, spec)).toBeUndefined();
    expect(deriver.plan('other', spec)).toBeUndefined();
    for (const change of [
      { path: 'elsewhere/clip.mov' },
      { path: 'inner/clip.mov' },
      { store: 'cloud' },
      { mimeType: 'image/svg+xml' },
    ]) {
      expect(
        deriver.plan('nas', { ...spec, files: [{ ...files[0], ...change }] }),
      ).toBeUndefined();
    }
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
