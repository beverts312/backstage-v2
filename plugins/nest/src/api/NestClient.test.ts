import { NestClient } from './NestClient';

const URL = 'http://test/api/nest/thermostats';

function setup(status: number, body: object) {
  const fetch = jest.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  const client = new NestClient({
    discoveryApi: { getBaseUrl: async () => 'http://test/api/nest' },
    fetchApi: { fetch } as any,
  });
  return { client, fetch };
}

describe('NestClient', () => {
  it('lists and gets thermostats', async () => {
    const { client, fetch } = setup(200, { name: 'Hall' });
    await client.listThermostats();
    await expect(client.getThermostat('a/B')).resolves.toEqual({
      name: 'Hall',
    });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([URL, `${URL}/a%2FB`]);
  });

  it('changes the state', async () => {
    const { client, fetch } = setup(200, { name: 'Hall' });
    await client.changeState('a', { heatCelsius: 20 });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(`${URL}/a`);
    expect(init).toMatchObject({ method: 'PATCH', body: '{"heatCelsius":20}' });
  });

  it("throws the backend's errors", async () => {
    const { client } = setup(429, {
      error: { name: 'NestRateLimitError', message: 'too many' },
      response: { statusCode: 429 },
    });
    const error = { statusCode: 429, cause: { message: 'too many' } };
    await expect(client.listThermostats()).rejects.toMatchObject(error);
    await expect(client.getThermostat('a')).rejects.toMatchObject(error);
    await expect(client.changeState('a', {})).rejects.toMatchObject(error);
  });
});
