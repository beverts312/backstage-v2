import { LocatedMedia } from '@beverts312/backstage-plugin-maps-common';
import { MapsClient } from './api';

const beach: LocatedMedia = {
  entityRef: 'mediaasset:default/beach',
  title: 'Beach',
  latitude: 1,
  longitude: 2,
};

describe('MapsClient', () => {
  const fetch = jest.fn();
  const client = new MapsClient({
    discoveryApi: { getBaseUrl: async id => `http://x/api/${id}` },
    fetchApi: { fetch },
  });

  it('gets the media of everything, or of one entity', async () => {
    fetch.mockImplementation(async () => Response.json({ items: [beach] }));
    expect(await client.getMedia()).toEqual([beach]);
    expect(await client.getMedia('mediacollection:default/summer')).toEqual([
      beach,
    ]);
    expect(fetch.mock.calls.map(([url]) => decodeURIComponent(url))).toEqual([
      'http://x/api/maps/media',
      'http://x/api/maps/media?relatedTo=mediacollection:default/summer',
    ]);
  });

  it('says what went wrong', async () => {
    fetch.mockResolvedValue(
      Response.json({ error: { message: 'Oh no' } }, { status: 500 }),
    );
    await expect(client.getMedia()).rejects.toThrow(/500|Oh no/);
  });
});
