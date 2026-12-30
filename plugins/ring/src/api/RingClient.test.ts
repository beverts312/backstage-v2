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
