import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  FakeGithub,
  RunningFakeGithub,
} from '@beverts312/backstage-plugin-catalog-repo-node/testUtils';
import request from 'supertest';
import { parseAllDocuments } from 'yaml';
import { placesPlugin } from './plugin';

const HOME = `# Our home.
apiVersion: places.beverts312.io/v1alpha1
kind: Place
metadata:
  name: home
spec:
  type: building
  owner: home
  floors:
    - id: ground
---
apiVersion: places.beverts312.io/v1alpha1
kind: Place
metadata:
  name: office
spec:
  type: room
  owner: home
  parent: home
  contents:
    # By the window.
    - ref: lamp
      position: { x: 1, y: 2 }
    - ref: thermostat # in the hall before
      position: { x: 3, y: 4 }
---
apiVersion: places.beverts312.io/v1alpha1
kind: Place
metadata:
  name: hall
spec:
  type: room
  owner: home
  parent: home
`;
const GARAGE = `apiVersion: places.beverts312.io/v1alpha1
kind: Place
metadata: { name: garage }
spec: { type: room, owner: home, parent: home, contents: [{ ref: resource:default/Thermostat }] }
`;
const URL = '/api/places/placement';
const THERMOSTAT = 'resource:default/thermostat';

const resource = (name: string, more: Partial<Entity> = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name },
  spec: { type: 'nest-thermostat' },
  ...more,
});

describe('placesPlugin', () => {
  let github: FakeGithub;
  let server: RunningFakeGithub;
  beforeEach(async () => {
    github = new FakeGithub({
      'places/home.yaml': HOME,
      'places/garage.yaml': GARAGE,
      'places/broken.yaml': 'secret: "x\n',
      'places/bad.yaml': GARAGE.replace('garage', 'bad').replace('room', 'x'),
      'places/old/shed.yaml': GARAGE.replace('garage', 'shed'),
    });
    server = await github.listen();
  });
  afterEach(() => server.close());

  async function start(
    options: { allow?: boolean; repo?: boolean; hidden?: string } = {},
  ) {
    const audit: any[] = [];
    const refreshed: string[] = [];
    const logger = mockServices.logger.mock();
    logger.child.mockReturnValue(logger);
    const entities = [
      resource('thermostat'),
      resource('spare'),
      resource('annotated', {
        metadata: {
          name: 'annotated',
          annotations: { 'places.beverts312.io/located-in': 'office' },
        },
      }),
      resource('elsewhere', {
        relations: [{ type: 'partOf', targetRef: 'place:default/cabin' }],
      }),
      ...parseAllDocuments(HOME).map(doc => {
        const entity = doc.toJS() as Entity;
        return entity.spec?.parent
          ? {
              ...entity,
              relations: [{ type: 'partOf', targetRef: 'place:default/home' }],
            }
          : entity;
      }),
    ];
    const catalog = catalogServiceMock({ entities });
    const backend = await startTestBackend({
      features: [
        placesPlugin,
        logger.factory,
        mockServices.rootConfig.factory({
          data: {
            integrations: {
              github: [
                {
                  host: 'github.example',
                  apiBaseUrl: server.url,
                  token: 'fake-token',
                },
              ],
            },
            catalog: {
              locations: ['places/*.yaml', 'users/*.yaml'].map(path => ({
                type: 'url',
                target: `https://github.example/me/catalog/blob/main/${path}`,
              })),
            },
            ...(options.repo !== false && {
              places: {
                catalogRepo: { url: 'https://github.example/me/catalog' },
              },
            }),
          },
        }),
        catalogServiceMock.mock({
          getEntityByRef: (ref: any, o: any) => catalog.getEntityByRef(ref, o),
          getEntities: async (query: any, o: any) => {
            const { items } = await catalog.getEntities(query, o);
            return {
              items: items.filter(
                item => stringifyEntityRef(item) !== options.hidden,
              ),
            };
          },
          getEntitiesByRefs: async (query: any, o: any) => {
            const { items } = await catalog.getEntitiesByRefs(query, o);
            return {
              items: items.map((item, i) =>
                query.entityRefs[i] === options.hidden ? undefined : item,
              ),
            };
          },
          refreshEntity: async (ref: any) => {
            refreshed.push(ref);
          },
        }).factory,
        mockServices.auditor.mock({
          createEvent: async (event: any) => ({
            success: async (more: any) => {
              audit.push({ id: event.eventId, ...event.meta, ...more?.meta });
            },
            fail: async ({ error }: any) => {
              audit.push({ id: event.eventId, ...event.meta, error });
            },
          }),
        }).factory,
        mockServices.permissions.mock({
          authorize: async (requests: any[]) =>
            requests.map(({ permission }) => ({
              result:
                options.allow !== false &&
                /^places\.(placement|layout)\.write$/.test(permission.name)
                  ? AuthorizeResult.ALLOW
                  : AuthorizeResult.DENY,
            })) as any,
        }).factory,
      ],
    });
    const put = (entityRef: string, placeRef?: string) =>
      request(backend.server).put(URL).send({ entityRef, placeRef });
    const save = (...layouts: object[]) =>
      request(backend.server).put('/api/places/layouts').send({ layouts });
    const query = async (...placeRefs: string[]) => {
      const { status, body } = await request(backend.server)
        .post('/api/places/layouts/query')
        .send({ placeRefs });
      expect(status).toBe(200);
      return body.layouts;
    };
    return { put, save, query, audit, refreshed, server: backend.server };
  }

  const file = (name: string) => github.filesOn('main')[`places/${name}.yaml`];
  const head = () => github.refs.get('heads/main')!;

  it('moves something to another room, in one commit', async () => {
    const { put, audit, refreshed } = await start();
    const { status, body } = await put(THERMOSTAT, 'place:default/hall');
    expect(status).toBe(200);
    expect(body.commitUrl).toContain('/commit/');
    expect(file('home')).toBe(
      HOME.replace(/ {4}- ref: thermostat.*\n.*\n/, '').replace(
        /(name: hall[^]*)$/,
        `$1  contents:\n    - ref: ${THERMOSTAT}\n`,
      ),
    );
    expect(file('garage')).not.toMatch(/thermostat/i);
    // It is a copy that the catalog doesn't read.
    expect(github.filesOn('main')['places/old/shed.yaml']).toMatch(
      /Thermostat/,
    );
    expect(github.commits.get(head())!.message).toBe(
      `Put ${THERMOSTAT} in place:default/hall\n\nBy user:default/mock in Backstage.`,
    );
    expect(refreshed).toHaveLength(1);
    expect(audit).toEqual([
      {
        id: 'placement-update',
        entityRef: THERMOSTAT,
        placeRef: 'place:default/hall',
        commitUrl: body.commitUrl,
      },
    ]);
  });

  it('keeps the position in the room where it stays', async () => {
    const { put } = await start();
    expect((await put(THERMOSTAT, 'place:default/office')).status).toBe(200);
    expect(file('home')).toBe(HOME);
    expect(file('garage')).not.toMatch(/thermostat/i);
    // Now there is nothing to change.
    const before = head();
    const { status, body } = await put(THERMOSTAT, 'place:default/office');
    expect([status, body]).toEqual([200, {}]);
    expect(head()).toBe(before);
  });

  it('takes something out of every place', async () => {
    const { put } = await start();
    expect((await put(THERMOSTAT)).status).toBe(200);
    expect(file('home')).toContain('- ref: lamp');
    expect(file('home') + file('garage')).not.toMatch(/ref:.*thermostat/i);
  });

  it.each([
    ['resource:default/nothing', 'place:default/hall', 404, 'not in the catal'],
    [THERMOSTAT, 'place:default/cellar', 404, 'not in the catalog repo'],
    [THERMOSTAT, 'place:default/shed', 404, 'not in the catalog repo'],
    [THERMOSTAT, 'place:default/bad', 400, 'has a mistake'],
    ['thermostat', 'place:default/hall', 400, 'kind'],
    ['resource:default/annotated', 'place:default/hall', 400, 'says itself'],
    ['resource:default/elsewhere', 'place:default/hall', 400, 'default/cabin'],
    ['place:default/office', 'place:default/hall', 400, "can't be put"],
  ])('refuses %s in %s', async (entityRef, placeRef, code, message) => {
    const { put, refreshed, audit } = await start();
    const before = head();
    const { status, body } = await put(entityRef, placeRef);
    expect(status).toBe(code);
    expect(body.error.message).toContain(message);
    expect(head()).toBe(before);
    expect(refreshed).toEqual([]);
    expect(audit).toEqual([expect.objectContaining({ entityRef, placeRef })]);
  });

  describe('several at once', () => {
    const LAMP = 'resource:default/annotated';
    const putAll = (app: any, ...placements: object[]) =>
      request(app).put('/api/places/placements').send({ placements });

    it('puts them in their places, in one commit', async () => {
      const { save, query, audit, refreshed, server: app } = await start();
      const placeRef = 'place:default/hall';
      await save({
        placeRef: 'place:default/office',
        version: 0,
        layout: { items: [{ ref: THERMOSTAT, position: { x: 1, y: 2 } }] },
      });
      const before = github.commits.size;
      const { status, body } = await putAll(
        app,
        { entityRef: THERMOSTAT, placeRef },
        { entityRef: LAMP, placeRef: 'place:default/office' },
        { entityRef: 'resource:default/spare' },
      );
      expect([status, Object.keys(body)]).toEqual([200, ['commitUrl']]);
      expect(github.commits.size).toBe(before + 1);
      expect(github.commits.get(head())!.message).toBe(
        [
          'Change where 3 things are',
          '',
          `- Put ${THERMOSTAT} in ${placeRef}`,
          `- Put ${LAMP} in place:default/office`,
          '- Take resource:default/spare out of its place',
          '',
          'By user:default/mock in Backstage.',
        ].join('\n'),
      );
      const [, office, hall] = file('home').split('---');
      expect(office).toContain('- ref: lamp');
      expect(office).toContain(`- ref: ${LAMP}`);
      expect(office).not.toContain('thermostat');
      expect(hall).toContain(`- ref: ${THERMOSTAT}`);
      expect(file('garage')).not.toMatch(/thermostat/i);
      expect((await query('place:default/office'))[0].layout.items).toEqual([]);
      expect(refreshed).toHaveLength(1);
      expect(audit.slice(1)).toEqual(
        [
          { entityRef: THERMOSTAT, placeRef },
          { entityRef: LAMP, placeRef: 'place:default/office' },
          { entityRef: 'resource:default/spare', placeRef: undefined },
        ].map(meta => ({
          id: 'placement-update',
          ...meta,
          commitUrl: body.commitUrl,
        })),
      );
    });

    it('says which it could not, and changes nothing', async () => {
      const { audit, server: app } = await start();
      const before = head();
      const placeRef = 'place:default/hall';
      const refused = await putAll(
        app,
        { entityRef: THERMOSTAT, placeRef },
        { entityRef: LAMP, placeRef },
        { entityRef: 'resource:default/nothing', placeRef },
      );
      expect(refused.status).toBe(400);
      const { message } = refused.body.error;
      expect(message).toContain(`${LAMP} says itself that it is in`);
      expect(message).toContain('resource:default/nothing is not in the cat');
      expect(message).not.toContain(THERMOSTAT);
      expect(audit).toHaveLength(3);
      expect(audit.every(({ error }) => error)).toBe(true);

      const twice = await putAll(
        app,
        { entityRef: THERMOSTAT, placeRef },
        { entityRef: 'Resource:Default/Thermostat' },
      );
      expect(twice.status).toBe(400);
      expect((await putAll(app)).status).toBe(400);
      const denied = await start({ allow: false });
      expect(
        (await putAll(denied.server, { entityRef: THERMOSTAT, placeRef }))
          .status,
      ).toBe(403);
      expect(head()).toBe(before);
    });
  });

  it('needs the permission, and a repo', async () => {
    const before = head();
    const denied = await start({ allow: false });
    expect((await denied.put(THERMOSTAT)).status).toBe(403);
    const without = await start({ repo: false });
    expect((await without.put(THERMOSTAT)).status).toBe(501);
    expect(
      (await request(without.server).get('/api/places/health')).body,
    ).toEqual({ status: 'ok' });
    expect(head()).toBe(before);
  });

  describe('layouts', () => {
    const HOUSE = 'place:default/home';
    const OFFICE = 'place:default/office';
    const HALL = 'place:default/hall';
    const outline = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 5 },
    ];
    const at = (ref: string) => ({ ref, position: { x: 1, y: 2 } });

    it('saves and returns those of several places', async () => {
      const { save, query, audit } = await start();
      const layouts = [
        {
          placeRef: OFFICE,
          version: 0,
          layout: { outline, openings: [], items: [at(THERMOSTAT)] },
        },
        {
          placeRef: HOUSE,
          version: 0,
          layout: { units: 'ft', floors: [{ id: 'ground' }], items: [] },
        },
      ];
      const { status, body } = await save(...layouts);
      expect([status, body]).toEqual([
        200,
        {
          layouts: [
            { placeRef: OFFICE, version: 1 },
            { placeRef: HOUSE, version: 1 },
          ],
        },
      ]);
      const stored = await query(HOUSE, OFFICE, HALL, 'place:default/none');
      expect(stored).toHaveLength(2);
      expect(stored).toEqual(
        expect.arrayContaining(
          layouts.map(layout => ({ ...layout, version: 1 })),
        ),
      );
      expect(audit).toEqual([
        { id: 'layouts-update', placeRefs: [OFFICE, HOUSE] },
      ]);
    });

    it('saves nothing if one was changed in the meantime', async () => {
      const { save, query } = await start();
      const change = (placeRef: string, version: number, height: number) => ({
        placeRef,
        version,
        layout: { height },
      });
      expect((await save(change(OFFICE, 0, 1))).status).toBe(200);
      expect((await save(change(OFFICE, 1, 2))).status).toBe(200);
      for (const version of [0, 1, 3]) {
        const { status, body } = await save(
          change(HALL, 0, 3),
          change(OFFICE, version, 3),
        );
        expect(status).toBe(409);
        expect(body.error.message).toContain(OFFICE);
      }
      expect(await query(OFFICE, HALL)).toEqual([
        expect.objectContaining({
          version: 2,
          layout: expect.objectContaining({ height: 2 }),
        }),
      ]);
    });

    it.each([
      [
        [{ placeRef: OFFICE, version: 0, layout: { height: -1 } }],
        400,
        'layout.height',
      ],
      [
        [{ placeRef: OFFICE, version: 0, layout: { units: 'm' } }],
        400,
        'units',
      ],
      [[{ placeRef: OFFICE, version: -1, layout: {} }], 400, 'version'],
      [
        [1, 2].map(() => ({ placeRef: HALL, version: 0, layout: {} })),
        400,
        'more than once',
      ],
      [
        [{ placeRef: 'place:default/none', version: 0, layout: {} }],
        404,
        'default/none',
      ],
      [[{ placeRef: THERMOSTAT, version: 0, layout: {} }], 404, 'not a place'],
    ])('refuses %j', async (layouts, code, message) => {
      const { save } = await start();
      const { status, body } = await save(...layouts);
      expect(status).toBe(code);
      expect(body.error.message).toContain(message);
    });

    it('hides those of places that the caller cannot read', async () => {
      const { save, query } = await start({ hidden: OFFICE });
      const layout = { height: 3 };
      expect((await save({ placeRef: HALL, version: 0, layout })).status).toBe(
        200,
      );
      expect(
        (await save({ placeRef: OFFICE, version: 0, layout })).status,
      ).toBe(404);
      expect(await query(HALL, OFFICE)).toHaveLength(1);
    });

    it('needs the permission to change them', async () => {
      const { save, query, audit } = await start({ allow: false });
      const { status, body } = await save({
        placeRef: OFFICE,
        version: 0,
        layout: {},
      });
      expect(status).toBe(403);
      expect(body.error.message).toContain('places.layout.write');
      expect(await query(OFFICE)).toEqual([]);
      expect(audit).toEqual([
        expect.objectContaining({ error: expect.anything() }),
      ]);
    });

    it('takes more than 100 kB', async () => {
      const { save } = await start();
      const items = Array.from({ length: 5000 }, (_, i) =>
        at(`resource:default/thing-${i}`),
      );
      const { status } = await save({
        placeRef: OFFICE,
        version: 0,
        layout: { items },
      });
      expect(status).toBe(200);
    });

    it('forgets the position of something that moves to another place', async () => {
      const { put, save, query } = await start();
      const lamp = at('resource:default/lamp');
      await save(
        ...[OFFICE, HALL].map(placeRef => ({
          placeRef,
          version: 0,
          layout: { items: [at(THERMOSTAT), lamp] },
        })),
      );
      expect((await put(THERMOSTAT, HALL)).status).toBe(200);
      const itemsIn = async (ref: string) => (await query(ref))[0];
      expect(await itemsIn(OFFICE)).toMatchObject({
        version: 2,
        layout: { items: [lamp] },
      });
      expect(await itemsIn(HALL)).toMatchObject({
        version: 1,
        layout: { items: [at(THERMOSTAT), lamp] },
      });
    });

    describe('history', () => {
      const change = (placeRef: string, version: number, layout: object) => ({
        placeRef,
        version,
        layout,
      });
      const api = (url: any) => {
        const buildingRef = HOUSE;
        const get = (path = '', query = {}) =>
          request(url)
            .get(`/api/places/layouts/history${path}`)
            .query({ buildingRef, ...query });
        const restore = (saveId: number) =>
          request(url)
            .post('/api/places/layouts/restore')
            .send({ buildingRef, saveId });
        return { get, restore };
      };

      it('lists, shows and restores what was saved', async () => {
        const { save, query, put, audit, server: url } = await start();
        const { get, restore } = api(url);
        expect((await get()).body).toEqual({ saves: [], hasMore: false });

        await save(change(OFFICE, 0, { items: [at(THERMOSTAT)] }));
        await save(
          change(OFFICE, 1, { height: 9, items: [at(THERMOSTAT)] }),
          change(HALL, 0, { height: 5 }),
        );
        await put(THERMOSTAT, HALL);
        const { body } = await get();
        expect(body.hasMore).toBe(false);
        expect(body.saves).toMatchObject([
          { id: 3, kind: 'move', placeRefs: [OFFICE] },
          { id: 2, kind: 'save', placeRefs: [HALL, OFFICE] },
          { id: 1, kind: 'save', savedBy: 'user:default/mock' },
        ]);
        expect(Date.parse(body.saves[0].savedAt)).not.toBeNaN();
        expect((await get('', { before: 2 })).body.saves).toHaveLength(1);

        const first = (await get('/1')).body;
        expect(first.save).toEqual(body.saves[2]);
        expect(first.layouts).toMatchObject([
          { placeRef: OFFICE, version: 1, layout: { items: [at(THERMOSTAT)] } },
        ]);

        expect((await restore(1)).body).toEqual({
          layouts: [
            { placeRef: OFFICE, version: 4 },
            { placeRef: HALL, version: 2 },
          ],
        });
        // The hall has none again, so the next one is a first one.
        expect(await query(OFFICE, HALL)).toEqual([
          { ...first.layouts[0], version: 4 },
        ]);
        expect((await get()).body.saves[0]).toMatchObject({
          id: 4,
          kind: 'restore',
          restoredFrom: 1,
        });
        expect(audit).toContainEqual({
          id: 'layouts-restore',
          buildingRef: HOUSE,
          saveId: 1,
        });
        expect((await save(change(HALL, 0, { height: 6 }))).body).toEqual({
          layouts: [{ placeRef: HALL, version: 3 }],
        });
        // That can be undone too. There is nothing to do the second time.
        expect((await restore(3)).body.layouts).toHaveLength(2);
        expect(await query(HALL)).toMatchObject([{ layout: { height: 5 } }]);
        expect((await restore(3)).body).toEqual({ layouts: [] });
      });

      it('needs the building, one of its versions and the permission', async () => {
        const { save, server: url } = await start();
        const { get, restore } = api(url);
        await save(change(HALL, 0, {}));
        for (const buildingRef of [HALL, 'place:default/none', THERMOSTAT]) {
          expect((await get('', { buildingRef })).status).toBe(404);
        }
        expect((await get('/7')).status).toBe(404);
        expect((await restore(7)).status).toBe(404);
        expect((await get('/x')).status).toBe(400);
        const denied = await start({ allow: false });
        expect((await api(denied.server).restore(1)).status).toBe(403);
      });

      it('leaves out places that the caller cannot read', async () => {
        const { save, server: url } = await start({ hidden: OFFICE });
        await save(change(HALL, 0, {}));
        const { saves } = (await api(url).get()).body;
        expect(saves).toMatchObject([{ placeRefs: [HALL] }]);
        const all = await start({ hidden: HOUSE });
        expect((await api(all.server).get()).status).toBe(404);
      });
    });
  });
});
