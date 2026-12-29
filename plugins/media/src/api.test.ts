import { MediaClient } from './api';

const url = 'http://localhost:7007/api/media/assets/default/film/files/0';

describe('MediaClient', () => {
  const fetch = jest.fn();
  const client = new MediaClient({
    discoveryApi: { getBaseUrl: async id => `http://localhost:7007/api/${id}` },
    fetchApi: { fetch },
  });
  beforeEach(() => fetch.mockReset());

  it('has a URL for each file', async () => {
    const entity = {
      apiVersion: 'x/v1',
      kind: 'MediaAsset',
      metadata: { name: 'film' },
    };
    await expect(client.getFileUrls(entity, 1)).resolves.toEqual([
      { url, downloadUrl: `${url}?download` },
    ]);
  });

  it.each([
    [200, 'unplayable'],
    [404, 'missing'],
    [503, 'unavailable'],
    [401, 'unavailable'],
  ])('takes status %d as %s', async (status, problem) => {
    fetch.mockResolvedValue({ status, ok: status === 200 });
    await expect(client.diagnose(url)).resolves.toBe(problem);
    expect(fetch).toHaveBeenCalledWith(url, { method: 'HEAD' });
  });

  it('takes a lost connection as unavailable', async () => {
    fetch.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(client.diagnose(url)).resolves.toBe('unavailable');
  });
});
