import { GoveeClient } from './GoveeClient';

const ID = 'AA:BB:CC:DD:EE:FF:00:01';
const URL =
  'http://test/api/govee/lights/AA%3ABB%3ACC%3ADD%3AEE%3AFF%3A00%3A01';

function setup(status: number, body: object) {
  const fetch = jest.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  const client = new GoveeClient({
    discoveryApi: { getBaseUrl: async () => 'http://test/api/govee' },
    fetchApi: { fetch } as any,
  });
  return { client, fetch };
}

describe('GoveeClient', () => {
  it('gets a light', async () => {
    const { client, fetch } = setup(200, { name: 'Lamp' });
    await expect(client.getLight(ID)).resolves.toEqual({ name: 'Lamp' });
    expect(fetch.mock.calls[0][0]).toBe(URL);
  });

  it('changes the state', async () => {
    const { client, fetch } = setup(200, { name: 'Lamp' });
    await client.changeState(ID, { brightness: 10 });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(URL);
    expect(init).toMatchObject({ method: 'PATCH', body: '{"brightness":10}' });
  });

  it("throws the backend's errors", async () => {
    const { client } = setup(429, {
      error: { name: 'GoveeRateLimitError', message: 'too many' },
      response: { statusCode: 429 },
    });
    const error = { statusCode: 429, cause: { message: 'too many' } };
    await expect(client.getLight(ID)).rejects.toMatchObject(error);
    await expect(client.changeState(ID, {})).rejects.toMatchObject(error);
  });
});
