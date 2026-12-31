import { mockCredentials } from '@backstage/backend-test-utils';
import {
  DefaultApiClient,
  DeviceState,
  MAX_DEVICES_PER_REQUEST,
  smartHomePermissions,
} from '@beverts312/backstage-plugin-smart-home-common';
import {
  DeviceError,
  DeviceProvider,
  DeviceReadings,
} from '@beverts312/backstage-plugin-smart-home-node';
import {
  as,
  createFakeProvider,
  startSmartHome,
} from './__testUtils__/startSmartHome';

const observedAt = '2026-01-01T12:00:00.000Z';
const urlOf = (name: string, more = '') =>
  `/api/smart-home/devices/default/${name}${more}`;

const lamp = {
  device: {
    type: 'light' as const,
    capabilities: { light: { brightness: true, color: false } },
  },
  state: {
    reachable: true,
    light: { on: false },
    diagnostics: { firmware: '1.2' },
  },
};
const strip = {
  device: { type: 'power-strip' as const, capabilities: { switch: {} } },
  state: {
    reachable: true,
    switch: {
      on: true,
      protected: false,
      outlets: [1, 2].map(outlet => ({
        outlet,
        name: `Outlet ${outlet}`,
        on: true,
        protected: false,
      })),
    },
  },
};
const doorbell = {
  device: {
    type: 'doorbell' as const,
    capabilities: {
      camera: { live: true, hasBattery: true },
      sensor: { measures: ['motion' as const] },
    },
  },
  state: {
    reachable: true,
    camera: { lastEvent: { kind: 'ding' as const, at: observedAt } },
    sensor: { motion: { detected: true, observedAt } },
    diagnostics: { batteryPercent: 80 },
  },
};
const thermostat = {
  device: {
    type: 'thermostat' as const,
    capabilities: {
      thermostat: {
        scale: 'celsius' as const,
        modes: ['heat' as const],
        eco: false,
        limits: { minCelsius: 10, maxCelsius: 30 },
      },
      sensor: { measures: ['temperature' as const] },
    },
  },
  state: { reachable: true, thermostat: { mode: 'heat' as const } },
};
const bridge = {
  device: {
    type: 'bridge' as const,
    capabilities: {},
    roomHint: 'Hall',
  },
  state: { reachable: true, diagnostics: { firmware: '9' } },
};
const warm: DeviceReadings = {
  reachable: true,
  readings: {
    temperature: { value: 21, observedAt },
    // Not one that the device is said to measure.
    humidity: { value: 40, observedAt },
  },
};

describe('smartHomePlugin', () => {
  it('is healthy without a provider or config', async () => {
    const { app, permissionsRegistry } = await startSmartHome({});
    const { body } = await app
      .get('/api/smart-home/health')
      .set('Authorization', mockCredentials.none.header());
    expect(body).toEqual({ status: 'ok' });
    expect(permissionsRegistry.addPermissions).toHaveBeenCalledWith(
      smartHomePermissions,
    );
  });

  describe('reading', () => {
    it('gives devices of several vendors through the client, in order', async () => {
      const hue = createFakeProvider('hue', { lamp, bridge });
      const kasa = createFakeProvider('kasa', { strip });
      const { port } = await startSmartHome({
        entities: [...hue.entities, ...kasa.entities],
        providers: [hue.provider, kasa.provider],
      });
      const client = new DefaultApiClient({
        discoveryApi: {
          getBaseUrl: async () => `http://localhost:${port}/api/smart-home`,
        },
      });
      const entityRefs = [
        'device:default/kasa-strip',
        'Device:default/HUE-lamp',
        'device:default/hue-bridge',
      ];
      const response = await client.getDevicesByRefs(
        { body: { entityRefs } },
        { token: mockCredentials.user.token('user:default/guest') },
      );
      expect((await response.json()).items).toEqual([
        {
          entityRef: entityRefs[0],
          capabilities: { switch: {} },
          state: strip.state,
        },
        {
          entityRef: entityRefs[1],
          capabilities: lamp.device.capabilities,
          state: lamp.state,
        },
        {
          entityRef: entityRefs[2],
          capabilities: {},
          roomHint: 'Hall',
          state: bridge.state,
        },
      ]);
      // Once for each vendor, however many devices.
      expect(hue.getStates.mock.calls).toEqual([[['lamp', 'bridge']]]);
    });

    it('says why there is no state, without failing the rest', async () => {
      const hue = createFakeProvider('hue', { lamp });
      const [entity] = hue.entities;
      const variant = (name: string, spec: object, more: object = {}) => ({
        ...entity,
        metadata: { ...entity.metadata, name },
        spec: { ...entity.spec, ...spec },
        ...more,
      });
      const { app, getAll } = await startSmartHome({
        entities: [
          entity,
          variant('gone', { deviceId: 'gone' }),
          variant('other', { provider: 'other' }),
          variant('broken', { type: 'toaster' }),
          variant('old', {}, { apiVersion: 'example.com/v1' }),
        ],
        providers: [hue.provider],
      });
      const items = await getAll('guest', [
        'hue-lamp',
        'gone',
        'other',
        'broken',
        'old',
        'nothing',
      ]);
      expect(items.map(({ problem }) => problem?.reason)).toEqual([
        undefined,
        'unknown-device',
        'no-provider',
        'invalid',
        'not-a-device',
        'not-found',
      ]);
      expect(items[3].problem.message).toContain('spec.type');

      const { body } = await app
        .get(urlOf('nothing'))
        .set('Authorization', as('guest'))
        .expect(404);
      expect(body.error.message).toBe(
        "There is no entity 'device:default/nothing'",
      );
    });

    it('does not say that a device is gone while some cannot be reached', async () => {
      const hue = createFakeProvider('hue', { lamp });
      const [entity] = hue.entities;
      const gone = {
        ...entity,
        metadata: { ...entity.metadata, name: 'gone' },
        spec: { ...entity.spec, deviceId: 'gone' },
      };
      const getStatus = jest.fn(() => 'partial' as const);
      const { getAll } = await startSmartHome({
        entities: [entity, gone],
        providers: [{ ...hue.provider, getStatus }],
      });
      expect((await getAll('guest', ['hue-lamp']))[0].state).toBeDefined();
      expect(getStatus).not.toHaveBeenCalled();
      const [found, missing] = await getAll('guest', ['hue-lamp', 'gone']);
      expect(found.problem).toBeUndefined();
      expect(missing.problem).toEqual({
        reason: 'unavailable',
        message:
          "Some devices of Fake hue can't be reached, and 'device:default/gone' isn't among the others",
      });
    });

    it('leaves out what the caller may not see', async () => {
      const ring = createFakeProvider('ring', { doorbell });
      const { getAll } = await startSmartHome({
        entities: ring.entities,
        providers: [ring.provider],
      });
      const [forAdmin] = await getAll('admin', ['ring-doorbell']);
      expect(forAdmin.state).toEqual(doorbell.state);

      const [forSensors] = await getAll('sensors', ['ring-doorbell']);
      expect(forSensors).toEqual({
        entityRef: 'device:default/ring-doorbell',
        capabilities: { sensor: { measures: ['motion'] } },
        staleAfterMs: 2 * 60 * 60_000,
        state: { reachable: true, sensor: doorbell.state.sensor },
      });

      ring.getStates.mockClear();
      for (const user of ['guest', 'viewer']) {
        const [item] = await getAll(user, ['ring-doorbell']);
        expect(item).toEqual({
          entityRef: 'device:default/ring-doorbell',
          problem: { reason: 'not-allowed', message: expect.any(String) },
        });
      }
      expect(ring.getStates).not.toHaveBeenCalled();
    });

    it('shows a recorder only to those who may see cameras', async () => {
      const nvr = createFakeProvider('nvr', {
        recorder: { ...bridge, device: { type: 'recorder', capabilities: {} } },
      });
      // Its entity can't make it something else.
      const [entity] = nvr.entities;
      const { getAll } = await startSmartHome({
        entities: [{ ...entity, spec: { ...entity.spec, type: 'bridge' } }],
        providers: [nvr.provider],
      });
      for (const user of ['guest', 'sensors', 'viewer']) {
        const [item] = await getAll(user, ['nvr-recorder']);
        expect(item).toEqual({
          entityRef: 'device:default/nvr-recorder',
          problem: { reason: 'not-allowed', message: expect.any(String) },
        });
      }
      expect(nvr.getStates).not.toHaveBeenCalled();
      const [item] = await getAll('admin', ['nvr-recorder']);
      expect(item.state).toEqual(bridge.state);
    });

    it('has the diagnostics of a sensor whose readings are followed', async () => {
      const readings = new Map([['probe', warm]]);
      const acme = createFakeProvider(
        'acme',
        {
          probe: {
            device: {
              type: 'sensor',
              capabilities: { sensor: { measures: ['temperature'] } },
            },
            state: { reachable: false, diagnostics: { batteryPercent: 9 } },
          },
        },
        { readings: { getKnownReadings: async () => readings } },
      );
      const { app, getAll } = await startSmartHome({
        entities: acme.entities,
        providers: [acme.provider],
      });
      const [item] = await getAll('sensors', ['acme-probe']);
      expect(item.state).toEqual({
        // By its readings, as without diagnostics.
        reachable: true,
        sensor: { temperature: warm.readings.temperature },
        diagnostics: { batteryPercent: 9 },
      });

      // Its readings are there without.
      acme.getStates.mockRejectedValue(new Error('down'));
      const [without] = await getAll('sensors', ['acme-probe']);
      expect(without.problem).toBeUndefined();
      expect(without.state.sensor).toEqual(item.state.sensor);

      acme.getStates.mockClear();
      await getAll('guest', ['acme-probe']);
      // As floor plans do, often and for many.
      const { body } = await app
        .post('/api/smart-home/devices/by-refs')
        .set('Authorization', as('sensors'))
        .send({
          entityRefs: ['device:default/acme-probe'],
          capabilities: ['sensor'],
        })
        .expect(200);
      expect(body.items[0].state).toEqual(without.state);
      expect(acme.getStates).not.toHaveBeenCalled();
    });

    it('takes what a device can do from the provider, not its entity', async () => {
      const ring = createFakeProvider('ring', { doorbell });
      const [entity] = ring.entities;
      const { app, getAll } = await startSmartHome({
        entities: [
          {
            ...entity,
            spec: {
              ...entity.spec,
              capabilities: ['light', 'switch'],
              measures: undefined,
            },
          },
        ].map(each => JSON.parse(JSON.stringify(each))),
        providers: [ring.provider],
      });
      const [item] = await getAll('guest', ['ring-doorbell']);
      expect(item.problem.reason).toBe('not-allowed');
      expect(JSON.stringify(item)).not.toContain(observedAt);
      await app
        .patch(urlOf('ring-doorbell'))
        .set('Authorization', as('admin'))
        .send({ light: { on: true } })
        .expect(400);
      expect(ring.provider.setState).not.toHaveBeenCalled();
    });

    it('gives nothing to those who may see nothing', async () => {
      const hue = createFakeProvider('hue', { lamp });
      const { app, getEntitiesByRefs } = await startSmartHome({
        entities: hue.entities,
        providers: [hue.provider],
      });
      const none = mockCredentials.none.header();
      for (const [header, status] of [
        [as('nobody'), 403],
        [none, 401],
      ] as const) {
        await app
          .get(urlOf('hue-lamp'))
          .set('Authorization', header)
          .expect(status);
        await app
          .get('/api/smart-home/providers')
          .set('Authorization', header)
          .expect(status);
      }
      expect(getEntitiesByRefs).not.toHaveBeenCalled();
    });

    it('reads the catalog as the caller', async () => {
      const { app, getEntitiesByRefs } = await startSmartHome({});
      await app.get(urlOf('x')).set('Authorization', as('guest'));
      expect(getEntitiesByRefs.mock.calls[0][1]).toEqual({
        credentials: expect.objectContaining({
          principal: expect.objectContaining({
            userEntityRef: 'user:default/guest',
          }),
        }),
      });
    });

    it('limits how many can be asked for', async () => {
      const { app } = await startSmartHome({});
      const ask = async (count: number) =>
        (
          await app
            .post('/api/smart-home/devices/by-refs')
            .set('Authorization', as('guest'))
            .send({ entityRefs: Array(count).fill('device:default/x') })
        ).status;
      expect(await ask(MAX_DEVICES_PER_REQUEST)).toBe(200);
      expect(await ask(MAX_DEVICES_PER_REQUEST + 1)).toBe(400);
    });
  });

  describe('a provider that fails', () => {
    const SECRET = 'connect ECONNREFUSED 192.168.1.20, key abc';
    const failing = async () => {
      throw new Error(SECRET);
    };

    it("doesn't affect others, and only the log says why", async () => {
      const hue = createFakeProvider('hue', { lamp });
      const list = createFakeProvider(
        'list',
        { lamp },
        { listDevices: failing },
      );
      const state = createFakeProvider(
        'state',
        { lamp },
        { getStates: failing },
      );
      const some = createFakeProvider(
        'some',
        { lamp },
        { getStates: async () => new Map() },
      );
      const all = [list, state, some, hue];
      const { app, audit, getAll, logger } = await startSmartHome({
        entities: all.flatMap(({ entities }) => entities),
        providers: all.map(({ provider }) => provider),
      });
      const items = await getAll('guest', [
        'list-lamp',
        'state-lamp',
        'some-lamp',
        'hue-lamp',
      ]);
      expect(items.map(({ problem }) => problem?.message)).toEqual([
        'Fake list is not available',
        'Fake state is not available',
        "Fake some gave no state of 'device:default/some-lamp'",
        undefined,
      ]);
      expect(items[3].state).toEqual(lamp.state);

      const { body } = await app
        .patch(urlOf('list-lamp'))
        .set('Authorization', as('admin'))
        .send({ light: { on: true } })
        .expect(503);
      expect(JSON.stringify([items, body, audit])).not.toContain('192.168');
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining("'list'"),
        expect.objectContaining({ message: SECRET }),
      );
    });

    it('shows users the errors that are for them', async () => {
      const hue = createFakeProvider(
        'hue',
        { lamp },
        {
          setState: async () => {
            throw new DeviceError('Too many requests', { status: 429 });
          },
        },
      );
      const { app } = await startSmartHome({
        entities: hue.entities,
        providers: [hue.provider],
      });
      const { body } = await app
        .patch(urlOf('hue-lamp'))
        .set('Authorization', as('admin'))
        .send({ light: { on: true } })
        .expect(429);
      expect(body.error.message).toBe('Too many requests');
    });

    it('says how each provider does', async () => {
      const providers: DeviceProvider[] = [
        createFakeProvider('b', {}, { getStatus: () => 'partial' }).provider,
        createFakeProvider('c', {}, { getStatus: failing }).provider,
        createFakeProvider(
          'a',
          {},
          { getStatus: async () => 'not-linked' as const },
        ).provider,
      ];
      const { app } = await startSmartHome({ providers });
      const { body } = await app
        .get('/api/smart-home/providers')
        .set('Authorization', as('guest'))
        .expect(200);
      expect(body.items).toEqual([
        { id: 'a', title: 'Fake a', status: 'not-linked' },
        { id: 'b', title: 'Fake b', status: 'partial' },
        { id: 'c', title: 'Fake c', status: 'unavailable' },
      ]);
    });
  });

  describe('changing', () => {
    async function start() {
      const hue = createFakeProvider('hue', { lamp });
      const kasa = createFakeProvider('kasa', { strip });
      const [entity] = kasa.entities;
      const context = await startSmartHome({
        entities: [
          ...hue.entities,
          entity,
          ...[true, [2]].map((value, i) => ({
            ...entity,
            metadata: { ...entity.metadata, name: `protected-${i}` },
            spec: { ...entity.spec, protected: value },
          })),
        ],
        providers: [hue.provider, kasa.provider],
      });
      const change = (user: string, name: string, body: object) =>
        context.app
          .patch(urlOf(name))
          .set('Authorization', as(user))
          .send(body);
      return { ...context, change, hue, kasa };
    }

    it('changes a device, gives its new state, and records it', async () => {
      const { audit, change, hue } = await start();
      const { body } = await change('admin', 'hue-lamp', {
        light: { brightness: 40 },
      }).expect(200);
      expect(body).toEqual({
        entityRef: 'device:default/hue-lamp',
        capabilities: lamp.device.capabilities,
        state: { ...lamp.state, light: { on: true, brightness: 40 } },
      });
      expect(hue.provider.setState).toHaveBeenCalledWith('lamp', {
        light: { on: true, brightness: 40 },
      });
      expect(audit).toEqual([
        {
          eventId: 'state-change',
          ok: true,
          entityRef: 'device:default/hue-lamp',
          change: { light: { brightness: 40 } },
          user: 'user:default/admin',
        },
      ]);
    });

    it('refuses and records those who may not, also services', async () => {
      const { app, audit, change, hue } = await start();
      const body = { light: { on: true } };
      await change('guest', 'hue-lamp', body).expect(403);
      await app
        .patch(urlOf('hue-lamp'))
        .set('Authorization', mockCredentials.service.header())
        .send(body)
        .expect(403);
      expect(audit.map(({ ok, user }) => [ok, user])).toEqual([
        [false, 'user:default/guest'],
        [false, undefined],
      ]);
      expect(hue.provider.setState).not.toHaveBeenCalled();
    });

    it.each([
      [{}],
      [{ light: { on: true }, switch: { on: true } }],
      [{ light: {} }],
      [{ light: { brightness: 0 } }],
      [{ light: { fan: 1 } }],
      [{ switch: { on: true } }],
      [{ camera: {} }],
    ])('refuses %j for a light', async body => {
      const { change, hue } = await start();
      await change('admin', 'hue-lamp', body).expect(400);
      expect(hue.provider.setState).not.toHaveBeenCalled();
    });

    it('never switches what the entity protects', async () => {
      const { change, getAll, kasa } = await start();
      const off = { on: false };
      for (const [name, body] of [
        ['protected-0', off],
        ['protected-0', { ...off, outlet: 1 }],
        ['protected-1', off],
        ['protected-1', { ...off, outlet: 2 }],
      ] as const) {
        await change('admin', name, { switch: body }).expect(403);
      }
      expect(kasa.provider.setState).not.toHaveBeenCalled();

      const [all, one] = await getAll('guest', ['protected-0', 'protected-1']);
      const outlets = (item: any) =>
        item.state.switch.outlets.map((each: any) => each.protected);
      expect([all.state.switch.protected, outlets(all)]).toEqual([
        true,
        [true, true],
      ]);
      expect([one.state.switch.protected, outlets(one)]).toEqual([
        true,
        [false, true],
      ]);

      await change('admin', 'protected-1', {
        switch: { ...off, outlet: 1 },
      }).expect(200);
      expect(kasa.provider.setState).toHaveBeenCalledTimes(1);
    });
  });

  describe('cameras', () => {
    async function start(options: Partial<DeviceProvider['camera']> = {}) {
      const live = {
        start: jest.fn(async () => ({
          answer: 'sdp',
          session: 'https://secret',
          durationMs: 30_000,
        })),
        end: jest.fn(async () => {}),
      };
      const ring = createFakeProvider(
        'ring',
        { doorbell, lamp },
        {
          camera: {
            getSnapshot: async () => ({
              data: Buffer.from('jpg'),
              contentType: 'image/jpeg',
              takenAt: new Date(observedAt),
            }),
            live,
            ...options,
          },
        },
      );
      const context = await startSmartHome({
        entities: ring.entities,
        providers: [ring.provider],
      });
      const watch = (user: string, body: object = {}) =>
        context.app
          .post(urlOf('ring-doorbell', '/live'))
          .set('Authorization', as(user))
          .send({ offer: 'o', ...body });
      return { ...context, live, watch };
    }

    it('gives snapshots to viewers, and records it', async () => {
      const { app, audit } = await start();
      const snapshot = (user: string, name = 'ring-doorbell') =>
        app.get(urlOf(name, '/snapshot')).set('Authorization', as(user));
      const { body, headers } = await snapshot('viewer').expect(200);
      expect(body).toEqual({
        image: {
          contentType: 'image/jpeg',
          data: Buffer.from('jpg').toString('base64'),
          takenAt: observedAt,
        },
      });
      expect(headers['cache-control']).toBe('private, no-store');
      await snapshot('sensors').expect(403);
      await snapshot('admin', 'ring-lamp').expect(400);
      expect(audit.map(({ eventId, ok, user }) => [eventId, ok, user])).toEqual(
        [
          ['snapshot', true, 'user:default/viewer'],
          ['snapshot', false, 'user:default/sensors'],
          ['snapshot', false, 'user:default/admin'],
        ],
      );
    });

    it('gives no image if there is none', async () => {
      const { app } = await start({ getSnapshot: async () => undefined });
      const { body } = await app
        .get(urlOf('ring-doorbell', '/snapshot'))
        .set('Authorization', as('viewer'))
        .expect(200);
      expect(body).toEqual({});
    });

    it('starts and ends live video, only for who started it', async () => {
      const { app, live, watch } = await start();
      await watch('sensors').expect(403);
      const { body } = await watch('viewer').expect(201);
      expect(body).toEqual({
        id: expect.any(String),
        answer: 'sdp',
        durationMs: 30_000,
      });
      const end = (user: string) =>
        app
          .delete(`/api/smart-home/live/${body.id}`)
          .set('Authorization', as(user))
          .expect(204);
      await end('admin');
      expect(live.end).not.toHaveBeenCalled();
      await end('viewer');
      await end('viewer');
      expect(live.end.mock.calls).toEqual([['https://secret']]);
    });

    it('records watching on only once, but not what follows another', async () => {
      const { audit, watch } = await start();
      const { body } = await watch('viewer').expect(201);
      await watch('viewer', { follows: body.id }).expect(201);
      expect(audit).toHaveLength(1);
      await watch('admin', { follows: body.id }).expect(201);
      await watch('viewer', { follows: 'unknown' }).expect(201);
      expect(audit.map(({ eventId }) => eventId)).toEqual(
        Array(3).fill('live'),
      );
    });

    it('has no live video if the provider has none', async () => {
      const { watch } = await start({ live: undefined });
      const { body } = await watch('viewer').expect(400);
      expect(body.error.message).toContain('has no live video');
    });
  });

  describe('sensors and live updates', () => {
    const smartHome = {
      admins: ['group:default/Admins'],
      access: {
        sensor: { readers: ['user:default/s'] },
        camera: { readers: ['user:default/c'], viewers: ['user:default/v'] },
      },
    };

    it('gives readings without asking the vendor for them, but for diagnostics', async () => {
      const nest = createFakeProvider(
        'nest',
        { thermostat },
        {
          readings: {
            getKnownReadings: async () => new Map([['thermostat', warm]]),
          },
        },
      );
      const acme = createFakeProvider(
        'acme',
        {
          lamp,
          meter: {
            ...thermostat,
            device: {
              type: 'sensor',
              capabilities: { sensor: { measures: ['temperature'] } },
            },
          },
        },
        {
          readings: {
            getKnownReadings: async () => new Map([['meter', warm]]),
          },
        },
      );
      const { getAll } = await startSmartHome({
        entities: [...nest.entities, ...acme.entities],
        providers: [nest.provider, acme.provider],
      });
      const sensor = { temperature: warm.readings.temperature };
      const items = await getAll('sensors', [
        'nest-thermostat',
        'acme-meter',
        'acme-lamp',
      ]);
      expect(items.map(({ problem, state }) => problem ?? state)).toEqual([
        { ...thermostat.state, sensor },
        { reachable: true, sensor },
        // It has one that not everyone may see, and all of these are public.
        lamp.state,
      ]);
      // For its battery and such, which are no readings.
      expect(acme.getStates.mock.calls).toEqual([[['meter', 'lamp']]]);
      const [forGuest] = await getAll('guest', ['nest-thermostat']);
      expect(forGuest.state).toEqual(thermostat.state);
    });

    it('only gives what is asked for, and asks vendors for nothing else', async () => {
      const readings = {
        getKnownReadings: async () => new Map([['thermostat', warm]]),
      };
      const nest = createFakeProvider('nest', { thermostat }, { readings });
      const hue = createFakeProvider('hue', { lamp, bridge });
      const [lampEntity] = hue.entities;
      const [thermostatEntity] = nest.entities;
      const gone = (name: string, entity: typeof lampEntity) => ({
        ...entity,
        metadata: { ...entity.metadata, name },
        spec: { ...entity.spec, provider: 'gone' },
      });
      const { app } = await startSmartHome({
        entities: [
          ...nest.entities,
          ...hue.entities,
          gone('old-lamp', lampEntity),
          gone('old-thermostat', thermostatEntity),
        ],
        providers: [nest.provider, hue.provider],
        smartHome: { staleAfter: { minutes: 90 } },
      });
      const ask = async (user: string, capabilities: string[]) => {
        const { body } = await app
          .post('/api/smart-home/devices/by-refs')
          .set('Authorization', as(user))
          .send({
            entityRefs: [
              'nest-thermostat',
              'hue-lamp',
              'hue-bridge',
              'old-lamp',
              'old-thermostat',
            ].map(name => `device:default/${name}`),
            capabilities,
          })
          .expect(200);
        return body.items.map(({ entityRef, ...item }: any) => item);
      };
      expect(await ask('sensors', ['sensor'])).toEqual([
        {
          capabilities: { sensor: thermostat.device.capabilities.sensor },
          staleAfterMs: 90 * 60_000,
          state: {
            reachable: true,
            sensor: { temperature: warm.readings.temperature },
          },
        },
        {},
        {},
        // Not the problem of someone who asks for sensors.
        {},
        { problem: expect.objectContaining({ reason: 'no-provider' }) },
      ]);
      expect(nest.getStates).not.toHaveBeenCalled();
      expect(hue.getStates).not.toHaveBeenCalled();

      const [forGuest] = await ask('guest', ['sensor']);
      expect(forGuest).toEqual({
        problem: expect.objectContaining({ reason: 'not-allowed' }),
      });
      await app
        .post('/api/smart-home/devices/by-refs')
        .set('Authorization', as('admin'))
        .send({ entityRefs: [], capabilities: ['lock'] })
        .expect(400);
    });

    it('leaves out diagnostics if it was not asked for everything', async () => {
      const diagnostics = { batteryPercent: 50 };
      const acme = createFakeProvider('acme', {
        cam: {
          device: {
            type: 'camera',
            capabilities: {
              sensor: { measures: ['temperature'] },
              camera: { live: false },
            },
          },
          state: {
            reachable: true,
            sensor: warm.readings,
            camera: {},
            diagnostics,
          },
        },
      });
      const { app } = await startSmartHome({
        entities: acme.entities,
        providers: [acme.provider],
      });
      const ask = async (more: object) =>
        (
          await app
            .post('/api/smart-home/devices/by-refs')
            .set('Authorization', as('admin'))
            .send({ entityRefs: ['device:default/acme-cam'], ...more })
            .expect(200)
        ).body.items[0].state;
      expect(await ask({})).toMatchObject({ diagnostics });
      const state = await ask({ capabilities: ['sensor'] });
      expect(Object.keys(state).sort()).toEqual(['reachable', 'sensor']);
    });

    it('still gives the last readings if the rest fails', async () => {
      const nest = createFakeProvider(
        'nest',
        { thermostat },
        {
          getStates: async (): Promise<Map<string, DeviceState>> => {
            throw new Error('down');
          },
          readings: {
            getKnownReadings: async () => new Map([['thermostat', warm]]),
          },
        },
      );
      const { getAll } = await startSmartHome({
        entities: nest.entities,
        providers: [nest.provider],
      });
      const [item] = await getAll('sensors', ['nest-thermostat']);
      expect(item).toMatchObject({
        state: {
          reachable: false,
          sensor: { temperature: { value: 21 } },
        },
        problem: { reason: 'unavailable' },
      });
    });

    it('asks a provider without sensors for nothing while no one looks', async () => {
      const hue = createFakeProvider('hue', { lamp });
      await startSmartHome({ providers: [hue.provider] });
      await new Promise(resolve => {
        setTimeout(resolve, 50);
      });
      expect(hue.provider.subscribe).toHaveBeenCalled();
      expect(hue.getStates).not.toHaveBeenCalled();
      expect(hue.provider.listDevices).not.toHaveBeenCalled();
    });

    it('tells everyone of lights, and only readers of the rest', async () => {
      const acme = createFakeProvider(
        'acme',
        {},
        {
          readings: { getKnownReadings: async () => new Map() },
        },
      );
      const { publish } = await startSmartHome({
        providers: [acme.provider],
        smartHome,
      });
      publish.mockRejectedValueOnce(new Error('must not matter'));
      acme.emit({ type: 'devices' });
      acme.emit({
        type: 'state',
        deviceIds: ['a'],
        capabilities: ['camera', 'light', 'sensor'],
      });
      acme.emit({ type: 'readings', readings: new Map([['b', warm]]) });
      const all = { type: 'broadcast' };
      const to = (user: string) => ({
        type: 'user',
        entityRef: ['group:default/admins', user],
      });
      const state = (capability: string, deviceId: string) => ({
        type: 'state',
        capabilities: [capability],
        devices: [{ provider: 'acme', deviceId }],
      });
      expect(
        publish.mock.calls.map(([{ channel, message, recipients }]) => {
          expect(channel).toBe('smart-home');
          return [recipients, message];
        }),
      ).toEqual([
        [all, { type: 'devices' }],
        [all, state('light', 'a')],
        [to('user:default/s'), state('sensor', 'a')],
        [to('user:default/c'), state('camera', 'a')],
        [to('user:default/s'), state('sensor', 'b')],
      ]);
    });

    it('tells nobody of sensors and cameras by default', async () => {
      const acme = createFakeProvider('acme', {});
      const { publish } = await startSmartHome({ providers: [acme.provider] });
      acme.emit({
        type: 'state',
        deviceIds: ['a'],
        capabilities: ['camera', 'sensor'],
      });
      acme.emit(undefined as any);
      expect(publish).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['two with the same ID', ['a', 'a'], {}, /two device providers/],
    ['an invalid ID', ['A!'], {}, /Device provider ID must be/],
    [
      'an interval that is too short',
      ['a'],
      { pollInterval: { seconds: 0 } },
      /pollInterval of the device provider 'a'/,
    ],
  ])('does not start with %s', async (_, ids, more, message) => {
    const readings = { getKnownReadings: async () => new Map(), ...more };
    await expect(
      startSmartHome({
        providers: ids.map(
          id => createFakeProvider(id, {}, { readings }).provider,
        ),
      }),
    ).rejects.toThrow(message);
  });
});
