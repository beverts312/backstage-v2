import { ConfigReader } from '@backstage/config';
import { Places } from './places';

const entity = (location: string) => ({
  apiVersion: 'x',
  kind: 'MediaAsset',
  metadata: {
    name: 'a',
    annotations: { 'backstage.io/managed-by-location': location },
  },
});

describe('Places', () => {
  const scan = (id: string, rest: object) => ({
    entityRef: `resource:default/${id}`,
    storeId: id,
    config: { id, store: id, layout: 'folder', ...rest },
  });
  const listScans = jest.fn(async () => ({
    scans: [
      scan('raw', { writeTo: { type: 'sidecar' } }),
      scan('bad', { writeTo: { type: 'git', url: 'nowhere' } }),
      scan('repo', {
        writeTo: {
          type: 'git',
          url: 'https://github.com/acme/media',
          path: 'assets',
        },
      }),
    ],
    isComplete: true,
  }));
  const places = new Places(
    new ConfigReader({
      media: { ingest: [{ id: 'nas', store: 'nas', layout: 'folder' }] },
    }),
    { listScans },
  );

  it('finds the YAML of scans of buckets in the catalog', async () => {
    expect(
      await places.find(entity('media-ingest:raw/clip/asset.yaml')),
    ).toMatchObject({ type: 'store', store: 'raw', path: 'clip/asset.yaml' });
    expect(
      await places.find(
        entity('url:https://github.com/acme/media/blob/main/assets/a.yaml'),
      ),
    ).toMatchObject({ type: 'git', path: 'assets/a.yaml' });
    expect(
      await places.find(entity('media-ingest:bad/clip/asset.yaml')),
    ).toMatchObject({ type: 'other' });
  });

  it('needs no catalog for those in the config', async () => {
    listScans.mockRejectedValueOnce(new Error('down'));
    expect(
      await places.find(entity('media-ingest:nas/clip/asset.yaml')),
    ).toMatchObject({ source: 'nas: clip/asset.yaml' });
  });
});
