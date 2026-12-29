import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  FakeGithub,
  RunningFakeGithub,
} from '@beverts312/backstage-plugin-catalog-repo-node/testUtils';
import request from 'supertest';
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

  async function start(options: { allow?: boolean; repo?: boolean } = {}) {
    const audit: any[] = [];
    const refreshed: string[] = [];
    const logger = mockServices.logger.mock();
    logger.child.mockReturnValue(logger);
    const entities = [
      resource('thermostat'),
      resource('annotated', {
        metadata: {
          name: 'annotated',
          annotations: { 'places.beverts312.io/located-in': 'office' },
        },
      }),
      resource('elsewhere', {
        relations: [{ type: 'partOf', targetRef: 'place:default/cabin' }],
      }),
      {
        ...resource('office'),
        apiVersion: 'places.beverts312.io/v1alpha1',
        kind: 'Place',
      },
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
                permission.name === 'places.placement.write'
                  ? AuthorizeResult.ALLOW
                  : AuthorizeResult.DENY,
            })) as any,
        }).factory,
      ],
    });
    const put = (entityRef: string, placeRef?: string) =>
      request(backend.server).put(URL).send({ entityRef, placeRef });
    return { put, audit, refreshed, server: backend.server };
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
});
