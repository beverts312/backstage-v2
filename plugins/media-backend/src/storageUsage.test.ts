import { Entity } from '@backstage/catalog-model';
import { getStorageUsage } from './storageUsage';

const asset = (name: string, files: object[]): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name },
  spec: {
    type: 'video',
    owner: 'group:default/studio',
    files: files.map(file => ({
      ...{ role: 'original', mimeType: 'video/mp4', ...file },
    })),
  } as Entity['spec'],
});
const resource = (name: string, spec: object): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name, namespace: 'default' },
  spec: { owner: 'group:default/studio', ...spec } as Entity['spec'],
});
const raw = resource('raw', {
  ...{ type: 'bucket', vendor: 'google', externalId: 'acme-raw' },
  ...{ region: 'US', storageClass: 'NEARLINE' },
  media: { store: 'raw', path: '/films/' },
});

describe('getStorageUsage', () => {
  it('counts a file once, whatever its bucket is called', () => {
    const estimateCost = jest.fn(() => 1.5);
    const usage = getStorageUsage({
      entities: [raw],
      configured: new Map([
        [
          'cloud',
          { type: 'gcs', vendor: 'google', bucket: 'acme-raw', prefix: '' },
        ],
      ]),
      estimateCost,
      assets: [
        asset('one', [{ store: 'raw', path: 'a.mp4' }]),
        asset('two', [
          { store: 'resource:raw', path: 'films/a.mp4', size: 10 },
          { store: 'cloud', path: 'films/a.mp4', size: 10 },
          { store: 'cloud', path: 'a.mp4', size: 5 },
          { store: 'cloud', path: 'b.mp4' },
        ]),
      ],
    });
    expect(usage).toEqual([
      {
        ...{ id: 'google/acme-raw', name: 'raw', type: 'gcs' },
        ref: 'resource:default/raw',
        ...{ files: 3, bytes: 15, unsizedFiles: 1, monthlyCost: 1.5 },
      },
    ]);
    expect(estimateCost).toHaveBeenCalledWith({
      ...{ vendor: 'google', bytes: 15 },
      ...{ region: 'US', storageClass: 'NEARLINE' },
    });
  });

  it('has no cost if no size is known', () => {
    const [usage] = getStorageUsage({
      ...{ entities: [raw], configured: new Map(), estimateCost: () => 0 },
      assets: [asset('one', [{ store: 'raw', path: 'a.mp4' }])],
    });
    expect(usage).toMatchObject({ files: 1, bytes: 0, unsizedFiles: 1 });
    expect(usage).not.toHaveProperty('monthlyCost');
  });

  it('has no cost for folders, other providers and unknown stores', () => {
    const usage = getStorageUsage({
      entities: [resource('share', { type: 'filesystem' })],
      configured: new Map([
        ['nas', { type: 'file', prefix: '' }],
        [
          'wasabi',
          {
            ...{ type: 's3', bucket: 'footage', prefix: '' },
            endpoint: 'https://s3.wasabisys.com',
          },
        ],
      ]),
      estimateCost: () => 1,
      assets: [
        asset('one', [
          { store: 'nas', path: 'a.mp4', size: 4 },
          { store: 'wasabi', path: 'a.mp4', size: 3 },
          { store: 'resource:default/share', path: 'a.mp4', size: 2 },
          { store: 'gone', path: 'a.mp4', size: 1 },
        ]),
        // Not valid, so nobody can load its files either.
        asset('bad', [{ store: 'nas', path: '../b.mp4', size: 100 }]),
      ],
    });
    expect(usage.map(({ name, type, bytes }) => [name, type, bytes])).toEqual([
      ['nas', 'file', 4],
      ['footage', 's3', 3],
      ['share', 'file', 2],
      ['gone', undefined, 1],
    ]);
    expect(usage.some(location => 'monthlyCost' in location)).toBe(false);
  });
});
