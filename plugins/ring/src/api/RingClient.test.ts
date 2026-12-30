import { RingClient } from './RingClient';

const URL = 'http://test/api/ring/link';

function setup(status: number, body?: object) {
  const fetch = jest.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(body && JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  const client = new RingClient({
    discoveryApi: { getBaseUrl: async () => 'http://test/api/ring' },
    fetchApi: { fetch } as any,
  });
  return { client, fetch };
}

describe('RingClient', () => {
  it('gets, claims and deletes the link', async () => {
    const { client, fetch } = setup(200, { status: 'linked' });
    expect(await client.getLink()).toEqual({ status: 'linked' });
    const claim = { nonce: 'n', time: '1' };
    expect(await client.claimLink(claim)).toEqual({ status: 'linked' });
    await client.unlink();
    expect(
      fetch.mock.calls.map(([url, init]) => [url, init?.method, init?.body]),
    ).toEqual([
      [URL, 'GET', undefined],
      [URL, 'POST', JSON.stringify(claim)],
      [URL, 'DELETE', undefined],
    ]);
  });

  it('gets devices, events and snapshots', async () => {
    const { client, fetch } = setup(200, { items: [] });
    expect(await client.listDevices()).toEqual([]);
    await client.listEvents();
    await client.listEvents({ deviceId: 'a.b', kind: 'ding', cursor: 'c' });
    await client.getSnapshot('a.b');
    await client.getSnapshot('a.b', { at: '2026-12-01T00:00:00Z' });
    expect(
      fetch.mock.calls.map(([url]) => url.replace('http://test/api/ring', '')),
    ).toEqual([
      '/devices',
      '/events',
      '/events?deviceId=a.b&kind=ding&cursor=c',
      '/devices/a.b/snapshot',
      '/devices/a.b/snapshot?at=2026-12-01T00%3A00%3A00Z',
    ]);
  });

  it('starts live video, and ends it also if the page is closed', async () => {
    const { client, fetch } = setup(200, { id: 'x' });
    await client.startLive('a.b', { offer: 'o' });
    await client.endLive('x');
    expect(
      fetch.mock.calls.map(([url, init]) => [
        init?.method,
        url.replace('http://test/api/ring', ''),
        init?.keepalive,
      ]),
    ).toEqual([
      ['POST', '/devices/a.b/live', undefined],
      ['DELETE', '/live/x', true],
    ]);
  });

  it('lists, adds and retries exports', async () => {
    const { client, fetch } = setup(200, { items: [] });
    const body = { bucketRef: 'b', folder: '', audio: true, events: [] };
    expect(await client.listExports()).toEqual([]);
    await client.listBuckets();
    await client.addExports(body);
    await client.retryExport('a/b');
    expect(
      fetch.mock.calls.map(([url, init]) => [
        init?.method,
        url.replace('http://test/api/ring', ''),
        init?.body,
      ]),
    ).toEqual([
      ['GET', '/exports', undefined],
      ['GET', '/buckets', undefined],
      ['POST', '/exports', JSON.stringify(body)],
      ['POST', '/exports/a%2Fb/retry', undefined],
    ]);
  });

  it("throws the backend's errors", async () => {
    const { client } = setup(400, {
      error: { name: 'InputError', message: 'too old' },
      response: { statusCode: 400 },
    });
    const error = { statusCode: 400, cause: { message: 'too old' } };
    await expect(client.getLink()).rejects.toMatchObject(error);
    await expect(
      client.claimLink({ nonce: 'n', time: '1' }),
    ).rejects.toMatchObject(error);
    await expect(client.unlink()).rejects.toMatchObject(error);
  });
});
