import { SensorsClient } from './SensorsClient';

const ref = { kind: 'Resource', namespace: 'default', name: 'office-sensor' };

function setup(status: number, body: object) {
  const fetch = jest.fn(
    async (_url: string) =>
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

  it("throws the backend's errors", async () => {
    const { client } = setup(403, {
      error: { name: 'NotAllowedError', message: 'no' },
      response: { statusCode: 403 },
    });
    await expect(client.getSensor(ref)).rejects.toMatchObject({
      statusCode: 403,
      cause: { message: 'no' },
    });
  });
});
