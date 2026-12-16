import { PageAsset } from '@beverts312/backstage-plugin-pages-common';
import { GcsAssetStorage } from './GcsAssetStorage';

const asset: PageAsset = {
  id: '0b1c2d3e-0000-4000-8000-000000000001',
  pageId: '0b1c2d3e-0000-4000-8000-000000000002',
  filename: 'diagram.png',
  mimeType: 'image/png',
  size: 3,
  createdBy: 'user:default/alice',
  createdAt: '2026-11-01T10:00:00.000Z',
};

/** A fake bucket that keeps objects in memory. */
function fakeBucket() {
  const objects = new Map<string, { data: Buffer; contentType: string }>();
  const bucket = {
    file: jest.fn((name: string) => ({
      save: async (
        data: Buffer,
        options: { contentType: string; resumable: boolean },
      ) => {
        objects.set(name, { data, contentType: options.contentType });
      },
      download: async (): Promise<[Buffer]> => {
        const object = objects.get(name);
        if (!object) {
          throw Object.assign(new Error('No such object'), { code: 404 });
        }
        return [object.data];
      },
    })),
  };
  return { bucket, objects };
}

describe('GcsAssetStorage', () => {
  it('stores bytes as an object named after the asset, with its type', async () => {
    const { bucket, objects } = fakeBucket();
    const storage = new GcsAssetStorage(bucket, 'pages/assets/');

    await storage.put(asset, Buffer.from([1, 2, 3]));

    expect([...objects.keys()]).toEqual([`pages/assets/${asset.id}`]);
    expect(objects.get(`pages/assets/${asset.id}`)).toEqual({
      data: Buffer.from([1, 2, 3]),
      contentType: 'image/png',
    });
  });

  it('reads the bytes back', async () => {
    const { bucket } = fakeBucket();
    const storage = new GcsAssetStorage(bucket, '');
    await storage.put(asset, Buffer.from('abc'));

    expect(await storage.get(asset)).toEqual(Buffer.from('abc'));
  });

  it('returns undefined for an object that is not there', async () => {
    const storage = new GcsAssetStorage(fakeBucket().bucket, '');
    expect(await storage.get(asset)).toBeUndefined();
  });

  it('does not hide other errors', async () => {
    const bucket = {
      file: () => ({
        save: async () => {},
        download: async (): Promise<[Buffer]> => {
          throw Object.assign(new Error('Forbidden'), { code: 403 });
        },
      }),
    };
    await expect(new GcsAssetStorage(bucket, '').get(asset)).rejects.toThrow(
      'Forbidden',
    );
  });

  it('fails the upload when the bucket does', async () => {
    const bucket = {
      file: () => ({
        save: async () => {
          throw new Error('Quota exceeded');
        },
        download: async (): Promise<[Buffer]> => [Buffer.alloc(0)],
      }),
    };
    await expect(
      new GcsAssetStorage(bucket, '').put(asset, Buffer.from('x')),
    ).rejects.toThrow('Quota exceeded');
  });
});
