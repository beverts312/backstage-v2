import { SensorsClient } from './SensorsClient';

const ref = { kind: 'Resource', namespace: 'default', name: 'office-sensor' };

function setup(status: number, body: object) {
  const fetch = jest.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  const client = new SensorsClient({
    discoveryApi: { getBaseUrl: async () => 'http://test/api/sensors' },
    fetchApi: { fetch } as any,
  });
  return { client, fetch };
}

describe('SensorsClient', () => {
  it('gets the sensor of an entity', async () => {
    const body = { staleAfterMs: 1, state: { reachable: true, readings: {} } };
    const { client, fetch } = setup(200, body);
    await expect(client.getSensor(ref)).resolves.toEqual(body);
    expect(fetch.mock.calls[0][0]).toBe(
      'http://test/api/sensors/sensors/Resource/default/office-sensor',
    );
  });

  it('gets several in one request, up to its limit', async () => {
    const refs = (n: number) => Array.from({ length: n }, (_, i) => `r${i}`);
    const { client, fetch } = setup(200, { staleAfterMs: 5, items: [{}] });
    await expect(client.getSensors(refs(200))).resolves.toEqual({
      staleAfterMs: 5,
      items: [{}],
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    const { items } = await client.getSensors(refs(201));
    expect(items).toHaveLength(2);
    expect(fetch).toHaveBeenCalledTimes(3);
    const { entityRefs } = JSON.parse(fetch.mock.calls[2][1]!.body as string);
    expect(entityRefs).toEqual(['r200']);
  });

  it("throws the backend's errors", async () => {
    const { client } = setup(403, {
      error: { name: 'NotAllowedError', message: 'no' },
      response: { statusCode: 403 },
    });
    await expect(client.getSensor(ref)).rejects.toMatchObject({
      statusCode: 403,
      cause: { message: 'no' },
    });
    await expect(client.getSensors(['a'])).rejects.toMatchObject({
      statusCode: 403,
    });
  });
});
