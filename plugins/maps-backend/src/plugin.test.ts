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
const contact: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: { name: 'jane', namespace: 'contacts' },
  spec: {
    profile: { displayName: 'Jane Example' },
    details: { location: 'Secretville' },
  },
};
const others: Entity[] = [
  { ...building('room', 'x'), spec: { type: 'room', parent: 'house' } },
  {
    ...contact,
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
    // They may see every contact.
    ['services', mockCredentials.service.header(), 403],
  ])('refuses %s', async (_, header, status) => {
    const { server } = await start({ entities: [building('house', 'Denver')] });
    await request(server)
      .get('/api/maps/locations')
      .set('Authorization', header)
      .expect(status);
    expect(asked).toEqual([]);
  });

  it('lists buildings and contacts, each once looked up', async () => {
    google = {
      Denver: found(['locality']),
      Secretville: found(['country']),
    };
    const { server, getEntities } = await start({
      entities: [
        building('house', 'Denver'),
        building('office', 'Denver'),
        contact,
        ...others,
      ],
      maps: { contacts: { enabled: true } },
    });
    const position = { latitude: 1.5, longitude: 2.5 };
    const items = [
      {
        entityRef: 'user:contacts/jane',
        type: 'contact',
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

  it('has no contacts by default, and does not send them to Google', async () => {
    const { server, getEntities } = await start({
      entities: [contact, building('house', 'Denver')],
    });
    const { body } = await list(server);
    expect(body.items).toEqual([
      expect.objectContaining({ entityRef: 'place:default/house' }),
    ]);
    expect(asked).toEqual(['Denver']);
    expect(JSON.stringify(getEntities.mock.calls[0][0])).not.toContain(
      'contacts',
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
      body.items.map((item: any) => [item.address, item.position?.precision]),
    ).toEqual([
      ['Brokenville', undefined],
      ['Denver', 'city'],
      ['Nowhere', undefined],
    ]);
    expect(logs()).toContain(
      'Could not look up 1 addresses: Google answered 500 (INTERNAL)',
    );
    expect(logs()).not.toMatch(/Brokenville|Denver|Nowhere|the-key/);

    // Only the one that failed is tried again.
    asked = [];
    await list(server);
    expect(asked).toEqual(['Brokenville']);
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
    expect(asked.length).toBeLessThanOrEqual(5);
    expect(logs()).toContain('Could not look up 30 addresses');
  });

  it('works without a key, and sends nothing', async () => {
    const { server } = await start({
      entities: [building('house', 'Denver')],
      maps: { geocoding: undefined },
    });
    const { body } = await list(server);
    expect(body.items).toHaveLength(1);
    expect(body.items[0].position).toBeUndefined();
    expect(asked).toEqual([]);
  });
});
