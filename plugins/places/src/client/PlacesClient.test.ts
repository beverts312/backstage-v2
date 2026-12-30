import { PlacesClient } from './PlacesClient';

const discoveryApi = { getBaseUrl: async () => 'http://places' };
const answer = (status: number, body: unknown) =>
  jest.fn(async (_url: any, _init?: any) => ({
    ok: status < 300,
    status,
    headers: { get: () => 'application/json' },
    json: async () => body,
    text: async () => JSON.stringify(body),
  })) as jest.Mock;

describe('PlacesClient', () => {
  it('splits requests for very many places', async () => {
    const fetch = answer(200, {
      layouts: [{ placeRef: 'x', version: 1, layout: {} }],
    });
    const client = new PlacesClient({ discoveryApi, fetchApi: { fetch } });
    const refs = Array.from({ length: 1001 }, (_, i) => `place:default/${i}`);
    expect(await client.getLayouts(refs)).toHaveLength(2);
    const sent = fetch.mock.calls.map(([, { body }]) => JSON.parse(body));
    expect(sent.flatMap(({ placeRefs }) => placeRefs)).toEqual(refs);
  });

  it('has no layouts without a places backend, and fails for other reasons', async () => {
    const get = (status: number) =>
      new PlacesClient({
        discoveryApi,
        fetchApi: { fetch: answer(status, {}) },
      }).getLayouts(['place:default/a']);
    expect(await get(404)).toEqual([]);
    await expect(get(503)).rejects.toThrow('503');
  });
});
