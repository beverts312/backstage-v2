import { StorageClient } from './api';

const bucket = { namespace: 'default', name: 'files' };
const base = 'http://test/api/storage';

function setup(status = 204, body?: object) {
  const fetch = jest.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(body && JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  const client = new StorageClient({
    discoveryApi: { getBaseUrl: async () => base },
    fetchApi: { fetch } as any,
  });
  return { client, fetch };
}

describe('StorageClient', () => {
  it('lists folders', async () => {
    const page = { folders: [], objects: [], maxUploadBytes: 1 };
    const { client, fetch } = setup(200, page);
    expect(await client.listObjects(bucket, '')).toEqual(page);
    await client.listObjects(bucket, 'a b/', 'x=');
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      `${base}/buckets/default/files/objects`,
      `${base}/buckets/default/files/objects?prefix=a+b%2F&pageToken=x%3D`,
    ]);
  });

  it('uploads, deletes and links to objects', async () => {
    const { client, fetch } = setup();
    const file = new File(['x'], 'a.txt', { type: 'text/plain' });
    await client.uploadObject(bucket, 'd/a&b', file);
    await client.uploadObject(bucket, 'a', new File(['x'], 'a'), {
      overwrite: true,
    });
    await client.deleteObject(bucket, 'a');
    const objects = `${base}/buckets/default/files/objects`;
    expect(fetch.mock.calls).toEqual([
      [
        `${objects}?key=d%2Fa%26b`,
        {
          method: 'PUT',
          body: file,
          headers: { 'Content-Type': 'text/plain' },
        },
      ],
      [
        `${objects}?key=a&overwrite=true`,
        expect.objectContaining({
          headers: { 'Content-Type': 'application/octet-stream' },
        }),
      ],
      [`${objects}?key=a`, { method: 'DELETE' }],
    ]);
    expect(await client.getDownloadUrl(bucket, 'd/a')).toBe(
      `${base}/download/default/files?key=d%2Fa`,
    );
  });

  it('gets the size', async () => {
    const usage = { bytes: 0, classes: [] };
    const { client, fetch } = setup(200, usage);
    expect(await client.getUsage(bucket)).toEqual(usage);
    expect(fetch.mock.calls[0][0]).toBe(`${base}/buckets/default/files/usage`);
  });

  it("throws the backend's errors", async () => {
    const { client } = setup(409, {
      error: { name: 'E', message: 'exists' },
      response: { statusCode: 409 },
    });
    await expect(client.deleteObject(bucket, 'a')).rejects.toMatchObject({
      statusCode: 409,
      cause: { message: 'exists' },
    });
  });
});
