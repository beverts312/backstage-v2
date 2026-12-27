import { HueClient } from './HueClient';

const target = { bridge: 'my home', resourceId: 'abc' };

function setup(status: number, body: object) {
  const fetch = jest.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  const client = new HueClient({
    discoveryApi: { getBaseUrl: async () => 'http://test/api/hue' },
    fetchApi: { fetch } as any,
  });
  return { client, fetch };
}

describe('HueClient', () => {
  it('gets a resource', async () => {
    const { client, fetch } = setup(200, { name: 'Lamp' });
    await expect(client.getResource(target)).resolves.toEqual({ name: 'Lamp' });
    expect(fetch.mock.calls[0][0]).toBe(
      'http://test/api/hue/bridges/my%20home/resources/abc',
    );
  });

  it('changes the state', async () => {
    const { client, fetch } = setup(200, { name: 'Lamp' });
    await client.changeState(target, { brightness: 10 });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('http://test/api/hue/bridges/my%20home/resources/abc');
    expect(init).toMatchObject({ method: 'PATCH', body: '{"brightness":10}' });
  });

  it("throws the backend's errors", async () => {
    const { client } = setup(503, {
      error: { name: 'ServiceUnavailableError', message: 'offline' },
      response: { statusCode: 503 },
    });
    const error = { statusCode: 503, cause: { message: 'offline' } };
    await expect(client.getResource(target)).rejects.toMatchObject(error);
    await expect(client.changeState(target, {})).rejects.toMatchObject(error);
  });

  describe('for resources asked for together', () => {
    const lamp = { bridge: 'home', resourceId: 'lamp', name: 'Lamp' };
    const desk = { bridge: 'home', resourceId: 'desk', name: 'Desk' };
    const respond = (status: number, body: object) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    const get = (client: HueClient, bridge: string, resourceId: string) =>
      client.getResource({ bridge, resourceId });

    it('makes one request', async () => {
      const { client, fetch } = setup(200, {
        bridges: [],
        items: [lamp, desk],
      });
      await expect(
        Promise.all([get(client, 'home', 'desk'), get(client, 'home', 'lamp')]),
      ).resolves.toEqual([desk, lamp]);
      expect(fetch.mock.calls.map(([url]) => url)).toEqual([
        'http://test/api/hue/resources',
      ]);
    });

    it('gives those not in the list their own error', async () => {
      const { client, fetch } = setup(200, {});
      fetch.mockImplementation(async url => {
        if (url.endsWith('/hue/resources')) {
          return respond(200, { bridges: [], items: [lamp] });
        }
        const status = url.includes('/work/') ? 503 : 404;
        return respond(status, { error: { name: 'E', message: 'x' } });
      });
      const results = await Promise.allSettled([
        get(client, 'home', 'lamp'),
        get(client, 'home', 'gone'),
        get(client, 'work', 'a'),
        get(client, 'work', 'b'),
      ]);
      expect(
        results.map(r =>
          r.status === 'fulfilled' ? r.value.name : r.reason.statusCode,
        ),
      ).toEqual(['Lamp', 404, 503, 503]);
      // The list, the missing light, and the offline bridge once.
      expect(fetch).toHaveBeenCalledTimes(3);
    });

    it('fails them all if the request does', async () => {
      const { client } = setup(403, { error: { name: 'E', message: 'x' } });
      const results = await Promise.allSettled([
        get(client, 'home', 'a'),
        get(client, 'home', 'b'),
      ]);
      expect(results.map((r: any) => r.reason.statusCode)).toEqual([403, 403]);
    });
  });
});
