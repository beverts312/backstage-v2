import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { createServiceFactory } from '@backstage/backend-plugin-api';
import { Entity } from '@backstage/catalog-model';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import request from 'supertest';
import mapsPlugin from './index';

jest.setTimeout(60_000);

const building = (name: string, city: string): Entity => ({
  apiVersion: 'places.beverts312.io/v1alpha1',
  kind: 'Place',
  metadata: { name, namespace: 'default', title: `The ${name}` },
  spec: { type: 'building', owner: 'home', address: { city } },
});
const person: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: { name: 'jane', namespace: 'people' },
  spec: {
    profile: { displayName: 'Jane Example' },
    details: { location: 'Secretville' },
  },
};
const asset = (name: string, spec: object): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name, namespace: 'default', title: `The ${name}` },
  spec: {
    type: 'image',
    owner: 'group:default/studio',
    files: [
      { role: 'original', store: 'nas', path: name, mimeType: 'image/png' },
    ],
    ...spec,
  } as Entity['spec'],
});
const others: Entity[] = [
  { ...building('room', 'x'), spec: { type: 'room', parent: 'house' } },
  {
    ...person,
    metadata: { name: 'alice', namespace: 'default' },
  },
];

const realFetch = global.fetch;

describe('maps plugin', () => {
  /** What Google was asked for. */
  let asked: string[];
  /** How Google answers, by address. */
  let google: Record<string, () => Response | Promise<Response>>;
  const found = (types: string[]) => () =>
    Response.json({
      results: [{ location: { latitude: 1.5, longitude: 2.5 }, types }],
    });

  beforeEach(() => {
    asked = [];
    google = {};
    global.fetch = jest.fn(async (input, init) => {
      const url = new URL(String(input));
      if (url.hostname !== 'geocode.googleapis.com') {
        return realFetch(input, init);
      }
      const address = url.searchParams.get('addressQuery')!;
      asked.push(address);
      return google[address]?.() ?? Response.json({});
    }) as typeof fetch;
  });
  afterEach(() => {
    global.fetch = realFetch;
  });

  async function start(options: { entities: Entity[]; maps?: object }) {
    const logger = mockServices.logger.mock();
    logger.child.mockReturnValue(logger);
    const catalog = catalogServiceMock({ entities: options.entities });
    const getEntities = jest.spyOn(catalog, 'getEntities');
    const { server } = await startTestBackend({
      features: [
        mapsPlugin,
        createServiceFactory({
          service: catalogServiceRef,
          deps: {},
          factory: () => catalog,
        }),
        logger.factory,
        mockServices.rootConfig.factory({
          data: {
            maps: { geocoding: { apiKey: 'the-key' }, ...options.maps },
          },
        }),
      ],
    });
    return {
      server,
      getEntities,
      logs: () =>
        JSON.stringify([
          logger.debug.mock.calls,
          logger.info.mock.calls,
          logger.warn.mock.calls,
          logger.error.mock.calls,
        ]),
    };
  }
  const list = (server: Parameters<typeof request>[0]) =>
    request(server)
      .get('/api/maps/locations')
      .set('Authorization', mockCredentials.user.header());

  it('answers /health without authentication', async () => {
    const { server } = await start({ entities: [] });
    await request(server).get('/api/maps/health').expect(200, { status: 'ok' });
  });

  it.each([
    ['nobody', mockCredentials.none.header(), 401],
    // They may see every person.
    ['services', mockCredentials.service.header(), 403],
  ])('refuses %s', async (_, header, status) => {
    const { server } = await start({ entities: [building('house', 'Denver')] });
    await request(server)
      .get('/api/maps/locations')
      .set('Authorization', header)
      .expect(status);
    expect(asked).toEqual([]);
  });

  it('lists buildings and people, each once looked up', async () => {
    google = {
      Denver: found(['locality']),
      Secretville: found(['country']),
    };
    const { server, getEntities } = await start({
      entities: [
        building('house', 'Denver'),
        building('office', 'Denver'),
        person,
        ...others,
      ],
      maps: { people: { enabled: true } },
    });
    const position = { latitude: 1.5, longitude: 2.5 };
    const items = [
      {
        entityRef: 'user:people/jane',
        type: 'person',
        title: 'Jane Example',
        address: 'Secretville',
        position: { ...position, precision: 'country' },
      },
      ...['house', 'office'].map(name => ({
        entityRef: `place:default/${name}`,
        type: 'building',
        title: `The ${name}`,
        address: 'Denver',
        position: { ...position, precision: 'city' },
      })),
    ];
    // At the same time, and again when it is cached.
    const answers = await Promise.all([list(server), list(server)]);
    answers.push(await list(server));
    for (const { status, body } of answers) {
      expect(status).toBe(200);
      expect(body).toEqual({ items });
    }
    expect(asked.sort()).toEqual(['Denver', 'Secretville']);
    // The catalog hides what they may not see.
    expect(getEntities.mock.calls[0][1]).toEqual({
      credentials: expect.objectContaining({
        principal: mockCredentials.user().principal,
      }),
    });
  });

  it('has no people by default, and does not send them to Google', async () => {
    const { server, getEntities } = await start({
      entities: [person, building('house', 'Denver')],
    });
    const { body } = await list(server);
    expect(body.items).toEqual([
      expect.objectContaining({ entityRef: 'place:default/house' }),
    ]);
    expect(asked).toEqual(['Denver']);
    expect(JSON.stringify(getEntities.mock.calls[0][0])).not.toContain(
      'people',
    );
  });

  it('has the rest if one is not found and one fails, and logs no address', async () => {
    google = {
      Denver: found(['locality']),
      Brokenville: () =>
        Response.json(
          { error: { status: 'INTERNAL', message: 'Oh no, Brokenville' } },
          { status: 500 },
        ),
    };
    const { server, logs } = await start({
      entities: [
        building('a', 'Brokenville'),
        building('b', 'Denver'),
        building('c', 'Nowhere'),
      ],
    });
    const { body } = await list(server);
    expect(
      body.items.map((item: any) => [
        item.address,
        item.position?.precision,
        item.lookupFailed,
      ]),
    ).toEqual([
      ['Brokenville', undefined, true],
      ['Denver', 'city', undefined],
      ['Nowhere', undefined, undefined],
    ]);
    expect(logs()).toContain(
      'Could not look up 1 addresses: Google answered 500 (INTERNAL)',
    );
    expect(logs()).not.toMatch(/Brokenville|Denver|Nowhere|the-key/);

    // Only the one that failed is tried again.
    asked = [];
    const again = await list(server);
    expect(asked).toEqual(['Brokenville']);
    expect(again.body.items.map((item: any) => item.lookupFailed)).toEqual([
      true,
      undefined,
      undefined,
    ]);
  });

  it('stops asking if Google refuses the key', async () => {
    const names = Array.from({ length: 30 }, (_, i) => `City ${i}`);
    google = Object.fromEntries(
      names.map(name => [name, () => Response.json({}, { status: 403 })]),
    );
    const { server, logs } = await start({
      entities: names.map((name, i) => building(`b${i}`, name)),
    });
    const { status, body } = await list(server);
    expect(status).toBe(200);
    expect(body.items).toHaveLength(30);
    // Also those that Google wasn't asked for.
    expect(body.items.every((item: any) => item.lookupFailed)).toBe(true);
    expect(asked.length).toBeLessThanOrEqual(5);
    expect(logs()).toContain('Could not look up 30 addresses');
  });

  describe('/media', () => {
    const SUMMER = 'mediacollection:default/summer';
    const byHand = { latitude: 0, longitude: -104.9903 };
    const fromFile = { latitude: -33.9, longitude: 151.2, altitude: 5 };
    const entities = [
      asset('pier', { metadata: { location: fromFile } }),
      asset('beach', { location: byHand, relatedTo: [SUMMER] }),
      asset('cabin', {
        location: byHand,
        metadata: { location: fromFile },
        relatedTo: ['place:default/cabin', SUMMER],
      }),
      asset('nowhere', { metadata: { camera: 'x' }, relatedTo: [SUMMER] }),
      building('house', 'Denver'),
    ];
    const maps = { media: { enabled: true } };
    const listMedia = (server: Parameters<typeof request>[0], query = '') =>
      request(server)
        .get(`/api/maps/media${query}`)
        .set('Authorization', mockCredentials.user.header());

    it('lists assets with a location, and first the one set by hand', async () => {
      const { server, getEntities } = await start({ entities, maps });
      const { status, body } = await listMedia(server);
      expect(status).toBe(200);
      expect(body).toEqual({
        items: [
          {
            entityRef: 'mediaasset:default/beach',
            title: 'The beach',
            ...byHand,
          },
          {
            entityRef: 'mediaasset:default/cabin',
            title: 'The cabin',
            ...byHand,
          },
          {
            entityRef: 'mediaasset:default/pier',
            title: 'The pier',
            ...{ latitude: -33.9, longitude: 151.2 },
          },
        ],
      });
      // The catalog hides what they may not see.
      expect(getEntities.mock.calls[0][1]).toEqual({
        credentials: expect.objectContaining({
          principal: mockCredentials.user().principal,
        }),
      });
      // It has positions already, so Google isn't needed.
      expect(asked).toEqual([]);
    });

    it('can have only those related to an entity', async () => {
      const { server } = await start({ entities, maps });
      const refsOf = async (ref: string) =>
        (await listMedia(server, `?relatedTo=${ref}`)).body.items.map(
          (item: any) => item.entityRef,
        );
      for (const ref of [
        SUMMER,
        encodeURIComponent(SUMMER),
        'MediaCollection:Summer',
      ]) {
        expect(await refsOf(ref)).toEqual([
          'mediaasset:default/beach',
          'mediaasset:default/cabin',
        ]);
      }
      expect(await refsOf('mediacollection:default/none')).toEqual([]);
    });

    it.each(['summer', '', 'a:b/c/d:e', 'a:b&relatedTo=c:d'])(
      'refuses relatedTo=%s',
      async ref => {
        const { server, getEntities } = await start({ entities, maps });
        const { status } = await listMedia(server, `?relatedTo=${ref}`);
        expect(status).toBe(400);
        expect(getEntities).not.toHaveBeenCalled();
      },
    );

    it('is empty by default, and does not ask the catalog', async () => {
      const { server, getEntities } = await start({ entities });
      expect((await listMedia(server)).body).toEqual({ items: [] });
      expect(getEntities).not.toHaveBeenCalled();
    });

    it.each([
      ['nobody', mockCredentials.none.header(), 401],
      ['services', mockCredentials.service.header(), 403],
    ])('refuses %s', async (_, header, status) => {
      const { server, getEntities } = await start({ entities, maps });
      await request(server)
        .get('/api/maps/media')
        .set('Authorization', header)
        .expect(status);
      expect(getEntities).not.toHaveBeenCalled();
    });
  });

  it('works without a key, and sends nothing', async () => {
    const { server } = await start({
      entities: [building('house', 'Denver')],
      maps: { geocoding: undefined },
    });
    const { body } = await list(server);
    expect(body.items).toHaveLength(1);
    expect(body.items[0].position).toBeUndefined();
    expect(body.items[0].lookupFailed).toBe(true);
    expect(asked).toEqual([]);
  });
});
