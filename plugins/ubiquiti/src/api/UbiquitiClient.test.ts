import { UbiquitiClient } from './UbiquitiClient';

const HOME = { console: 'home', site: 'my site' };

function setup(status: number, body: object) {
  const fetch = jest.fn(
    async (_url: string) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  const client = new UbiquitiClient({
    discoveryApi: { getBaseUrl: async () => 'http://test/api/ubiquiti' },
    fetchApi: { fetch } as any,
  });
  return { client, fetch };
}

describe('UbiquitiClient', () => {
  it('shares a request between those who ask at the same time', async () => {
    const { client, fetch } = setup(200, { items: [] });
    const [a, b] = await Promise.all([
      client.listDevices(HOME),
      client.listDevices(HOME),
    ]);
    expect([a, b]).toEqual([{ items: [] }, { items: [] }]);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'http://test/api/ubiquiti/consoles/home/sites/my%20site/devices',
    ]);
    await client.listDevices(HOME);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("throws the backend's errors", async () => {
    const { client } = setup(503, {
      error: { name: 'ServiceUnavailableError', message: 'offline' },
      response: { statusCode: 503 },
    });
    await expect(client.listDevices(HOME)).rejects.toMatchObject({
      statusCode: 503,
      cause: { message: 'offline' },
    });
  });
});
