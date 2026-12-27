import { UbiquitiClient } from './UbiquitiClient';

const HOME = { console: 'home', site: 'my site' };

function setup(status: number, body: object) {
  const fetch = jest.fn(
    async (_url: string, _init?: RequestInit) =>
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

  it('reads and imports clients', async () => {
    const { client, fetch } = setup(200, { items: [] });
    const imports = [
      {
        macAddress: '00:00:5e:00:53:13',
        name: 'doorbell',
        type: 'camera',
        owner: 'group:default/home',
      },
    ];
    await client.listClients(HOME);
    await client.previewImport(HOME, imports);
    await client.importClients(HOME, imports);
    const base = 'http://test/api/ubiquiti/consoles/home/sites/my%20site';
    const body = JSON.stringify({ clients: imports });
    expect(fetch.mock.calls).toEqual([
      [`${base}/clients`, expect.objectContaining({ method: 'GET' })],
      [
        `${base}/imports/preview`,
        expect.objectContaining({ method: 'POST', body }),
      ],
      [`${base}/imports`, expect.objectContaining({ method: 'POST', body })],
    ]);
  });

  it('previews and makes associations', async () => {
    const { client, fetch } = setup(200, {});
    const changes = [
      { entityRef: 'resource:default/tv', action: 'associate' as const },
    ];
    await client.previewAssociation(HOME, changes);
    await client.associateEntities(HOME, changes);
    const base = 'http://test/api/ubiquiti/consoles/home/sites/my%20site';
    const request = expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ changes }),
    });
    expect(fetch.mock.calls).toEqual([
      [`${base}/associations/preview`, request],
      [`${base}/associations`, request],
    ]);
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
