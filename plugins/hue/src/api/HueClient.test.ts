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
});
