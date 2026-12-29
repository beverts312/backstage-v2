import { KasaClient } from './KasaClient';

const REF = 'resource:default/lamp';
const URL = 'http://test/api/kasa/devices/resource/default/lamp';

function setup(status: number, body: object) {
  const fetch = jest.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  const client = new KasaClient({
    discoveryApi: { getBaseUrl: async () => 'http://test/api/kasa' },
    fetchApi: { fetch } as any,
  });
  return { client, fetch };
}

describe('KasaClient', () => {
  it('lists devices', async () => {
    const { client, fetch } = setup(200, { items: [] });
    await expect(client.listDevices()).resolves.toEqual({ items: [] });
    expect(fetch.mock.calls[0][0]).toBe('http://test/api/kasa/devices');
  });

  it('gets and changes the device of an entity', async () => {
    const { client, fetch } = setup(200, { name: 'Lamp' });
    await expect(client.getDevice(REF)).resolves.toEqual({ name: 'Lamp' });
    await client.changeState(REF, { on: true, outlet: 2 });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([URL, URL]);
    expect(fetch.mock.calls[1][1]).toMatchObject({
      method: 'PATCH',
      body: '{"on":true,"outlet":2}',
    });
  });

  it("throws the backend's errors", async () => {
    const { client } = setup(403, {
      error: { name: 'NotAllowedError', message: 'protected' },
      response: { statusCode: 403 },
    });
    const error = { statusCode: 403, cause: { message: 'protected' } };
    await expect(client.listDevices()).rejects.toMatchObject(error);
    await expect(client.getDevice(REF)).rejects.toMatchObject(error);
    await expect(client.changeState(REF, {})).rejects.toMatchObject(error);
  });
});
