import { createServiceFactory } from '@backstage/backend-plugin-api';
import { permissionsServiceFactory } from '@backstage/backend-defaults/permissions';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import catalogBackend from '@backstage/plugin-catalog-backend';
import permissionBackend from '@backstage/plugin-permission-backend';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import catalogMediaModule from '@beverts312/backstage-plugin-catalog-backend-module-media';
import catalogProtectModule from '@beverts312/backstage-plugin-catalog-backend-module-protect';
import catalogSmartHomeModule from '@beverts312/backstage-plugin-catalog-backend-module-smart-home';
import {
  FAKE_PROTECT,
  FakeProtectConsole,
} from '@beverts312/backstage-plugin-protect-node/testUtils';
import smartHomeBackend from '@beverts312/backstage-plugin-smart-home-backend';
import smartHomeProtectModule from '@beverts312/backstage-plugin-smart-home-backend-module-protect';
import request from 'supertest';
import { httpAuth } from './__testUtils__/httpAuth';
import appPolicy from './index';

const user = (name: string) => `user:default/${name}`;
const refOf = (type: string, id: string) =>
  `device:default/protect-${type}-${id}`;
const REFS = {
  recorder: refOf('recorder', FAKE_PROTECT.recorder),
  sensor: refOf('sensor', FAKE_PROTECT.sensor),
  camera: refOf('camera', FAKE_PROTECT.camera),
  floodlight: refOf('floodlight', FAKE_PROTECT.floodlight),
};
type Name = keyof typeof REFS;
const NAMES = Object.keys(REFS) as Name[];

/** The real policy, catalog and smart home backend, with a fake console. */
async function start(config: { smartHome: object; protect?: object }) {
  const protect = new FakeProtectConsole();
  const fake = await protect.listen();
  const audit: object[] = [];
  const signals: any[] = [];
  const record =
    (ok: boolean, { eventId, meta }: any) =>
    async () => {
      // The catalog has events too.
      if (eventId === 'snapshot') {
        audit.push({ ok, user: meta.user, entityRef: meta.entityRef });
      }
    };
  const backend = await startTestBackend({
    features: [
      mockServices.rootConfig.factory({
        data: {
          permission: { enabled: true },
          catalog: { rules: [{ allow: ['Device'] }] },
          smartHome: config.smartHome,
          protect: {
            ...config.protect,
            consoles: [
              { name: 'home', host: fake.url, apiKey: FAKE_PROTECT.apiKey },
            ],
          },
        } as any,
      }),
      mockServices.auditor.mock({
        createEvent: async (event: any) => ({
          success: record(true, event),
          fail: record(false, event),
        }),
      }).factory,
      createServiceFactory({
        service: signalsServiceRef,
        deps: {},
        factory: () => ({
          publish: async (signal: any) => {
            signals.push(signal);
          },
        }),
      }),
      httpAuth,
      permissionsServiceFactory,
      permissionBackend,
      appPolicy,
      catalogBackend,
      // The policy uses its rules.
      catalogMediaModule,
      catalogProtectModule,
      catalogSmartHomeModule,
      smartHomeBackend,
      smartHomeProtectModule,
    ],
  });
  const by = (name?: string) =>
    name
      ? mockCredentials.user.header(user(name))
      : mockCredentials.none.header();
  /** The state of each, or why there is none. */
  const look = async (name?: string) => {
    const response = await request(backend.server)
      .post('/api/smart-home/devices/by-refs')
      .set('Authorization', by(name))
      .send({ entityRefs: Object.values(REFS) });
    return {
      status: response.status,
      items: Object.fromEntries(
        (response.body.items ?? []).map((item: any, i: number) => [
          NAMES[i],
          item,
        ]),
      ) as Record<Name, any>,
    };
  };
  const visibleTo = async (name?: string) => {
    const { items } = await look(name);
    return NAMES.filter(each => items[each]?.state);
  };
  const urlOf = (ref: string, what: string) =>
    `/api/smart-home/devices/default/${ref.split('/')[1]}/${what}`;
  const getSnapshot = (name: string, ref: string = REFS.camera) =>
    request(backend.server)
      .get(urlOf(ref, 'snapshot'))
      .set('Authorization', by(name));
  const snapshot = async (authorization: string) =>
    (
      await request(backend.server)
        .get(urlOf(REFS.camera, 'snapshot'))
        .set('Authorization', authorization)
    ).status;
  const watchLive = (name: string) =>
    request(backend.server)
      .post(urlOf(REFS.camera, 'live'))
      .set('Authorization', by(name))
      .send({ offer: 'offer' });

  // Until the entities are in the catalog.
  const deadline = Date.now() + 20_000;
  for (;;) {
    const { items } = await look('admin');
    if (NAMES.every(name => items[name]?.problem?.reason !== 'not-found')) {
      break;
    }
    if (Date.now() > deadline) {
      throw new Error('Timed out');
    }
    await new Promise(done => setTimeout(done, 100));
  }
  return {
    audit,
    by,
    getSnapshot,
    look,
    protect,
    signals,
    snapshot,
    url: fake.url,
    watchLive,
    visibleTo,
    stop: async () => {
      await backend.stop();
      await fake.close();
    },
  };
}

describe('who may see what of UniFi Protect', () => {
  describe('with a list for each role', () => {
    let context: Awaited<ReturnType<typeof start>>;
    beforeAll(async () => {
      context = await start({
        smartHome: {
          admins: [user('admin')],
          access: {
            light: { controllers: [user('lights')] },
            sensor: { readers: [user('sensors')] },
            camera: { readers: [user('reader')], viewers: [user('viewer')] },
          },
        },
      });
    }, 60_000);
    afterAll(() => context?.stop());

    it('shows each what they may see', async () => {
      const { visibleTo } = context;
      expect(await visibleTo('admin')).toEqual(NAMES);
      // A camera is also a sensor, of motion.
      expect(await visibleTo('sensors')).toEqual([
        'sensor',
        'camera',
        'floodlight',
      ]);
      expect(await visibleTo('reader')).toEqual(['recorder', 'camera']);
      expect(await visibleTo('viewer')).toEqual([]);
      expect(await visibleTo('lights')).toEqual([]);
      expect(await visibleTo('other')).toEqual([]);
    });

    it('leaves out the part of a camera that is not for them', async () => {
      const forAdmin = (await context.look('admin')).items.camera;
      expect(forAdmin.capabilities).toEqual({
        sensor: { measures: ['motion'] },
        camera: { live: false },
      });
      expect(forAdmin.state.diagnostics).toBeDefined();
      const forSensors = (await context.look('sensors')).items.camera;
      expect(forSensors.capabilities).toEqual({
        sensor: { measures: ['motion'] },
      });
      expect(forSensors.state).not.toHaveProperty('diagnostics');
      const forReader = (await context.look('reader')).items.camera;
      expect(forReader.capabilities).toEqual({ camera: { live: false } });
      expect(forReader.state).not.toHaveProperty('sensor');
    });

    it('tells who may only see lights nothing of a floodlight', async () => {
      const { items } = await context.look('lights');
      expect(items.floodlight).toEqual({
        entityRef: REFS.floodlight,
        problem: {
          reason: 'not-allowed',
          message: `You are not allowed to see the state of '${REFS.floodlight}'`,
        },
      });
    });

    it('needs someone who is signed in', async () => {
      expect(await context.look()).toEqual({ status: 401, items: {} });
      expect(await context.snapshot(context.by())).toBe(401);
    });

    it('gives snapshots to viewers and admins, and records every try', async () => {
      const { audit, by, snapshot } = context;
      audit.length = 0;
      const tries: [string, number][] = [
        ['admin', 200],
        ['viewer', 200],
        ['reader', 403],
        ['sensors', 403],
        ['other', 403],
      ];
      for (const [name, status] of tries) {
        expect([name, await snapshot(by(name))]).toEqual([name, status]);
      }
      expect(audit).toEqual(
        tries.map(([name, status]) => ({
          ok: status === 200,
          user: user(name),
          entityRef: REFS.camera,
        })),
      );
      // Permission checks always allow other services, so that has to be refused too.
      audit.length = 0;
      expect(await snapshot(mockCredentials.service.header())).toBe(403);
      expect(audit).toMatchObject([{ ok: false }]);
    });

    describe('snapshots', () => {
      let shared: Awaited<ReturnType<typeof start>>;
      // Another one, so that no image is shared with the tests above.
      beforeAll(async () => {
        shared = await start({
          smartHome: {
            admins: [user('admin')],
            access: {
              sensor: { readers: [user('sensors')] },
              camera: { readers: [user('reader')], viewers: [user('viewer')] },
            },
          },
        });
      }, 60_000);
      afterAll(() => shared?.stop());

      it('asks the console once for many, but checks and records each', async () => {
        const { audit, getSnapshot, protect } = shared;
        const names = ['admin', 'viewer', 'reader', 'viewer', 'other', 'admin'];
        const answers = await Promise.all(names.map(name => getSnapshot(name)));
        expect(answers.map(({ status }) => status)).toEqual([
          200, 200, 403, 200, 403, 200,
        ]);
        expect(
          protect.requests.filter(path => path.endsWith('/snapshot')),
        ).toHaveLength(1);
        const images = answers.flatMap(({ body }) => body.image ?? []);
        expect(images).toHaveLength(4);
        expect(new Set(images.map(({ data }) => data)).size).toBe(1);
        const inOrder = (items: object[]) =>
          items.map(item => JSON.stringify(item)).sort();
        expect(inOrder(audit)).toEqual(
          inOrder(
            names.map((name, i) => ({
              ok: answers[i].status === 200,
              user: user(name),
              entityRef: REFS.camera,
            })),
          ),
        );
      });

      it('says why there is none, and nothing of the console', async () => {
        const { getSnapshot, url } = shared;
        const camera = await getSnapshot('viewer');
        const offline = await getSnapshot(
          'viewer',
          refOf('camera', FAKE_PROTECT.offlineCamera),
        );
        expect(offline.status).toBe(503);
        expect(offline.body.error.message).toBe('The camera is offline');
        const unknown = await getSnapshot('viewer', refOf('camera', 'none'));
        expect(unknown.status).toBe(404);
        for (const { headers, text } of [camera, offline, unknown]) {
          expect(headers['cache-control']).toBe('private, no-store');
          const all = JSON.stringify(headers) + text;
          expect(all).not.toContain(new URL(url).host);
          expect(all).not.toContain(FAKE_PROTECT.apiKey);
          expect(all).not.toMatch(/rtsps?:/);
        }
      });

      it('has no live video', async () => {
        const { watchLive } = shared;
        const { body, status } = await watchLive('admin');
        expect(status).toBe(400);
        expect(body.error.message).toContain('has no live video');
        expect((await watchLive('reader')).status).toBe(403);
      });

      it('tells only who may see a camera that something happened', async () => {
        const { getSnapshot, protect, signals } = shared;
        const told = () =>
          signals.flatMap(({ message, recipients }) =>
            message.type === 'state'
              ? [{ of: message.capabilities, to: recipients.entityRef }]
              : [],
          );
        const until = async (capability: string) => {
          const deadline = Date.now() + 5_000;
          while (!told().some(({ of }) => of.includes(capability))) {
            if (Date.now() > deadline) throw new Error('Not told');
            await new Promise(done => setTimeout(done, 10));
          }
        };
        signals.length = 0;
        await getSnapshot('viewer');
        expect(signals).toEqual([]);

        protect.setMotion(FAKE_PROTECT.camera, true);
        await until('sensor');
        // Those who see cameras but not sensors aren't told of motion.
        expect(told()).toEqual([
          { of: ['sensor'], to: [user('admin'), user('sensors')] },
        ]);
        signals.length = 0;
        protect.update(FAKE_PROTECT.camera, { state: 'DISCONNECTED' });
        await until('camera');
        for (const { of, to } of told()) {
          expect(to).toEqual([
            user('admin'),
            user(of.includes('camera') ? 'reader' : 'sensors'),
          ]);
        }
        expect(
          signals.filter(({ recipients }) => recipients.type === 'broadcast'),
        ).toEqual([]);
      });
    });
  });

  it('shows only admins anything by default, whatever is set for Protect', async () => {
    const everyone = [user('other')];
    const { by, snapshot, stop, visibleTo } = await start({
      smartHome: { admins: [user('admin')] },
      protect: {
        admins: everyone,
        readers: everyone,
        viewers: everyone,
        access: {
          sensor: { readers: everyone },
          camera: { readers: everyone, viewers: everyone },
        },
        // Owning the devices gives nothing either.
        catalog: { owner: user('other') },
      },
    });
    try {
      expect(await visibleTo('admin')).toEqual(NAMES);
      expect(await visibleTo('other')).toEqual([]);
      expect(await snapshot(by('admin'))).toBe(200);
      expect(await snapshot(by('other'))).toBe(403);
    } finally {
      await stop();
    }
  }, 60_000);
});
