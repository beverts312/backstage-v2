import { mockServices } from '@backstage/backend-test-utils';
import { NestEvent } from '@beverts312/backstage-plugin-nest-common';
import {
  DEVICE_ID,
  deviceName,
  PROJECT,
  RECORDED_EVENT,
  SECRETS,
  StubGoogle,
  SUBSCRIPTION,
} from './__testUtils__/StubGoogle';
import { ApiTraits, TRAITS } from './google';
import { NestLimits } from './limits';
import { NestHome } from './NestHome';

/** An event about the thermostat, some time from now. */
const eventOf = (traits: ApiTraits, inMs = 0) => ({
  timestamp: new Date(Date.now() + inMs).toISOString(),
  resourceUpdate: { name: deviceName(DEVICE_ID), traits },
});
const HUMID = { ambientHumidityPercent: 55 };
const setpoint = (heatCelsius: number) => ({
  [TRAITS.setpoint]: { heatCelsius, coolCelsius: 24 },
});

async function waitFor(check: () => void | Promise<void>) {
  const end = performance.now() + 3_000;
  for (;;) {
    try {
      await check();
      return;
    } catch (error) {
      if (performance.now() > end) throw error;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
  }
}

describe('NestHome', () => {
  let google: StubGoogle;
  let url: string;
  let home: NestHome | undefined;
  let events: NestEvent[];
  const logger = mockServices.logger.mock();

  beforeEach(async () => {
    jest.clearAllMocks();
    google = new StubGoogle();
    url = await google.start();
    events = [];
  });

  afterEach(async () => {
    home?.stop();
    home = undefined;
    await google.stop();
  });

  function create(options: { limits?: Partial<NestLimits>; live?: boolean }) {
    home = new NestHome({
      config: {
        projectId: PROJECT,
        clientId: 'client',
        clientSecret: SECRETS.clientSecret,
        refreshToken: SECRETS.refreshToken,
        limits: { minCelsius: 10, maxCelsius: 30 },
        apiUrl: url,
        ...(options.live && { events: { subscription: SUBSCRIPTION } }),
      },
      logger,
      emit: event => events.push(event),
      limits: {
        reads: [{ count: 100, ms: 1_000 }],
        pullMs: 10,
        retryMs: 10,
        maxRetryMs: 20,
        ...options.limits,
      },
    });
    home.start();
    return home;
  }

  /** Waits until events are asked for. */
  async function createLive(limits?: Partial<NestLimits>) {
    const live = create({ limits, live: true });
    await waitFor(() => expect(google.count('pull')).toBeGreaterThan(1));
    return live;
  }

  describe('reading', () => {
    it('asks for nothing by itself, and shares what it read', async () => {
      const nest = create({});
      await new Promise(resolve => setTimeout(resolve, 50));
      expect(google.requests).toEqual([]);
      const [devices, state] = await Promise.all([
        nest.listDevices(),
        nest.getState(DEVICE_ID),
      ]);
      expect(devices).toMatchObject([
        { deviceId: DEVICE_ID, scale: 'fahrenheit' },
      ]);
      expect(state).toMatchObject({ mode: 'heat-cool', humidityPercent: 23 });
      await nest.getState(DEVICE_ID);
      expect(google.count('list')).toBe(1);
      expect(google.count('token')).toBe(1);
    });

    it('leaves out devices that are not thermostats', async () => {
      google.devices.push({
        name: deviceName('camera'),
        type: 'sdm.devices.types.CAMERA',
      });
      const nest = create({});
      expect(await nest.listDevices()).toHaveLength(1);
      await expect(nest.getState('camera')).rejects.toMatchObject({
        name: 'NotFoundError',
      });
    });

    it('tells what is different when it reads again', async () => {
      const nest = create({ limits: { stateMs: 0 } });
      await nest.getState(DEVICE_ID);
      expect(events).toEqual([]);
      google.setTraits({ [TRAITS.humidity]: { ambientHumidityPercent: 40 } });
      expect(await nest.getState(DEVICE_ID)).toMatchObject({
        humidityPercent: 40,
      });
      expect(events).toEqual([{ type: 'state', deviceIds: [DEVICE_ID] }]);
      events.length = 0;
      google.devices[0].parentRelations = [{ displayName: 'Hall' }];
      expect(await nest.listDevices()).toMatchObject([{ name: 'Hall' }]);
      expect(events).toEqual([{ type: 'devices' }]);
      events.length = 0;
      google.devices = [];
      expect(await nest.listDevices()).toEqual([]);
      expect(events).toEqual([{ type: 'devices' }]);
    });

    it('signs in again when the token is refused', async () => {
      google.answers.list = [{ status: 401 }];
      expect(await create({}).listDevices()).toHaveLength(1);
      expect(google.count('token')).toBe(2);
    });

    it.each([
      [
        'an expired sign-in',
        'token',
        { status: 400, body: { error: 'invalid_grant' } },
        /expired or was revoked/,
      ],
      [
        'a wrong secret',
        'token',
        { status: 401, body: { error: 'invalid_client' } },
        /nest.clientSecret/,
      ],
      ['an outage', 'list', { status: 503, body: 'oops' }, /status 503/],
      ['something else', 'list', { status: 200, body: '<html>' }, /not what/],
      [
        'no permission',
        'list',
        { status: 403, body: { error: { message: 'Not enabled' } } },
        /Not enabled/,
      ],
    ])('explains %s without secrets', async (_, action, answer, message) => {
      google.answers[action] = [answer];
      const error = await create({})
        .listDevices()
        .catch(e => e);
      expect(error).toMatchObject({
        name: 'ServiceUnavailableError',
        message: expect.stringMatching(message),
      });
      for (const secret of Object.values(SECRETS)) {
        expect(String(error.stack)).not.toContain(secret);
      }
    });

    it('leaves Google alone after a 429', async () => {
      google.answers.list = [{ status: 429, headers: { 'retry-after': '30' } }];
      const nest = create({});
      for (let i = 0; i < 2; i++) {
        await expect(nest.listDevices()).rejects.toMatchObject({
          name: 'NestRateLimitError',
          message: expect.stringMatching(/in 30 seconds/),
        });
      }
      expect(google.count('list')).toBe(1);
    });
  });

  describe('what is known', () => {
    const known = async (nest: NestHome) => (await nest.getKnownStates())[0];
    const pause = () => new Promise(resolve => setTimeout(resolve, 20));

    it('asks Google only once, however old it is', async () => {
      const nest = create({ limits: { stateMs: 0 } });
      const first = await known(nest);
      expect(first).toMatchObject({
        deviceId: DEVICE_ID,
        state: { humidityPercent: 23 },
      });
      expect(Date.parse(first.observedAt!)).toBeGreaterThan(
        Date.now() - 10_000,
      );
      await pause();
      // Without events, nothing says that it is still right.
      expect(await known(nest)).toEqual(first);
      expect(google.count('list')).toBe(1);
    });

    it('asks again after an hour', async () => {
      const nest = create({ limits: { resyncMs: 10, stateMs: 0 } });
      await known(nest);
      await pause();
      await known(nest);
      expect(google.count('list')).toBe(2);
    });

    it('fails if the last reading did, until one works', async () => {
      const nest = create({ limits: { stateMs: 0 } });
      await known(nest);
      google.answers.list = [{ status: 503 }, { status: 503 }];
      await expect(nest.listDevices()).rejects.toThrow(/status 503/);
      await expect(known(nest)).rejects.toThrow(/status 503/);
      expect(await known(nest)).toMatchObject({ deviceId: DEVICE_ID });
      await known(nest);
      expect(google.count('list')).toBe(4);
    });

    it('stays right while events come in, but not while offline', async () => {
      const nest = await createLive();
      const time = async () => Date.parse((await known(nest)).observedAt!);
      const connected = (status: string, inMs: number) =>
        eventOf({ [TRAITS.connectivity]: { status } }, inMs);
      google.sendEvent(eventOf({ [TRAITS.humidity]: HUMID }));
      await waitFor(() => expect(google.acknowledged).toHaveLength(1));
      const before = Date.now();
      await waitFor(async () =>
        expect(await time()).toBeGreaterThanOrEqual(before),
      );
      expect(events).toHaveLength(1);

      google.sendEvent(connected('OFFLINE', 10));
      await waitFor(async () =>
        expect((await known(nest)).state.reachable).toBe(false),
      );
      const last = await time();
      await pause();
      expect(await time()).toBe(last);

      google.sendEvent(connected('ONLINE', 100));
      await waitFor(async () => expect(await time()).toBeGreaterThan(last));
      expect(google.count('list')).toBe(1);
    });

    it('has no time for one that was never online', async () => {
      google.setTraits({ [TRAITS.connectivity]: { status: 'OFFLINE' } });
      const state = await known(create({}));
      expect(state.state.reachable).toBe(false);
      expect(state).not.toHaveProperty('observedAt');
    });
  });

  describe('changes', () => {
    it('sends a command, and shows the change already', async () => {
      const nest = create({});
      const state = await nest.setState(DEVICE_ID, { heatCelsius: 20 });
      expect(state).toMatchObject({ heatCelsius: 20, coolCelsius: 24.011658 });
      expect(google.commands()).toEqual([
        [
          'ThermostatTemperatureSetpoint.SetRange',
          { heatCelsius: 20, coolCelsius: 24.011658 },
        ],
      ]);
      expect(events).toEqual([{ type: 'state', deviceIds: [DEVICE_ID] }]);
      expect(google.count('list')).toBe(1);
    });

    it('sends only the last of quick changes', async () => {
      const nest = create({});
      await nest.getState(DEVICE_ID);
      let open!: (value?: unknown) => void;
      google.gates.command = new Promise(resolve => {
        open = resolve;
      });
      const changes = [18, 19, 20, 21].map(heatCelsius =>
        nest.setState(DEVICE_ID, { heatCelsius }),
      );
      await waitFor(() => expect(google.count('command')).toBe(1));
      open();
      const states = await Promise.all(changes);
      expect(states[3].heatCelsius).toBe(21);
      expect(google.commands().at(-1)![1].heatCelsius).toBe(21);
      expect(google.count('command')).toBeLessThanOrEqual(2);
    });

    it('judges a change by what is being sent', async () => {
      const nest = create({});
      const first = nest.setState(DEVICE_ID, { mode: 'heat' });
      await waitFor(() => expect(google.count('command')).toBe(1));
      const second = nest.setState(DEVICE_ID, { heatCelsius: 20 });
      await Promise.all([first, second]);
      expect(await second).toMatchObject({ mode: 'heat', heatCelsius: 20 });
      expect(google.commands().at(-1)).toEqual([
        'ThermostatTemperatureSetpoint.SetHeat',
        { heatCelsius: 20 },
      ]);
    });

    it('refuses only the change that is not possible', async () => {
      const nest = create({});
      const [good, bad] = await Promise.allSettled([
        nest.setState(DEVICE_ID, { heatCelsius: 20 }),
        nest.setState(DEVICE_ID, { heatCelsius: 35 }),
      ]);
      expect(good.status).toBe('fulfilled');
      expect(bad).toMatchObject({ reason: { name: 'InputError' } });
      expect(google.count('command')).toBe(1);
    });

    it('reads what a new mode is set to', async () => {
      const nest = create({ limits: { settleMs: 20 } });
      const state = await nest.setState(DEVICE_ID, { mode: 'heat' });
      expect(state).toMatchObject({ mode: 'heat' });
      expect(state).not.toHaveProperty('heatCelsius');
      google.setTraits({
        [TRAITS.mode]: { mode: 'HEAT', availableModes: ['HEAT'] },
        [TRAITS.setpoint]: { heatCelsius: 16 },
      });
      await waitFor(async () =>
        expect(await nest.getState(DEVICE_ID)).toMatchObject({
          mode: 'heat',
          heatCelsius: 16,
        }),
      );
      expect(google.count('list')).toBe(2);
    });

    it('keeps a change that was made while reading', async () => {
      const nest = create({ limits: { stateMs: 30 } });
      await nest.getState(DEVICE_ID);
      let open!: (value?: unknown) => void;
      google.gates.command = new Promise(resolve => {
        open = resolve;
      });
      const change = nest.setState(DEVICE_ID, { heatCelsius: 21 });
      await waitFor(() => expect(google.count('command')).toBe(1));
      google.gates.list = change;
      await new Promise(resolve => setTimeout(resolve, 40));
      const reading = nest.getState(DEVICE_ID);
      await waitFor(() => expect(google.count('list')).toBe(2));
      open();
      expect(await reading).toMatchObject({ heatCelsius: 21 });
    });

    it('says why Google refused, and reads again', async () => {
      google.answers.command = [
        { status: 400, body: { error: { message: 'Not in this mode' } } },
      ];
      const nest = create({});
      await expect(
        nest.setState(DEVICE_ID, { heatCelsius: 20 }),
      ).rejects.toMatchObject({
        name: 'NestCommandError',
        message: 'Google refused the change: Not in this mode',
      });
      expect(await nest.getState(DEVICE_ID)).toMatchObject({
        heatCelsius: 17.926147,
      });
      expect(google.count('list')).toBe(2);
    });

    it('stays within the limit for commands', async () => {
      const nest = create({
        limits: { thermostat: [{ count: 2, ms: 60_000 }] },
      });
      await nest.setState(DEVICE_ID, { heatCelsius: 19 });
      await nest.setState(DEVICE_ID, { heatCelsius: 20 });
      await expect(
        nest.setState(DEVICE_ID, { heatCelsius: 21 }),
      ).rejects.toMatchObject({ name: 'NestRateLimitError' });
      expect(google.count('command')).toBe(2);
      expect(await nest.getState(DEVICE_ID)).toMatchObject({ heatCelsius: 20 });
    });
  });

  describe('events', () => {
    it('is idle but for asking for events', async () => {
      await createLive();
      await waitFor(() => expect(google.count('pull')).toBeGreaterThan(5));
      expect(google.count('list')).toBe(1);
      expect(google.count('command')).toBe(0);
      expect(google.count('acknowledge')).toBe(0);
    });

    it('takes over the recorded event', async () => {
      const nest = await createLive();
      google.sendEvent({
        ...eventOf(RECORDED_EVENT.resourceUpdate!.traits!, 10),
      });
      await waitFor(() =>
        expect(events).toEqual([{ type: 'state', deviceIds: [DEVICE_ID] }]),
      );
      // What the event does not have stays.
      expect(await nest.getState(DEVICE_ID)).toMatchObject({
        heatCelsius: 18.481703,
        humidityPercent: 23,
      });
      await waitFor(() => expect(google.acknowledged).toEqual(['ack-1']));
      expect(google.count('list')).toBe(1);
    });

    it('ignores events that come late', async () => {
      const nest = await createLive();
      google.sendEvent(eventOf(setpoint(21), 200));
      google.sendEvent(eventOf(setpoint(20), 100));
      google.sendEvent(eventOf(setpoint(12), -60_000));
      await waitFor(() => expect(google.acknowledged).toHaveLength(3));
      expect(await nest.getState(DEVICE_ID)).toMatchObject({ heatCelsius: 21 });
    });

    it('gets past messages that mean nothing here', async () => {
      const nest = await createLive();
      google.sendEvent('not json');
      google.sendEvent('null');
      google.sendEvent({ timestamp: new Date().toISOString() });
      google.sendEvent({ resourceUpdate: { traits: {} } });
      google.sendEvent(eventOf(setpoint(20), 10));
      await waitFor(async () =>
        expect(await nest.getState(DEVICE_ID)).toMatchObject({
          heatCelsius: 20,
        }),
      );
      await waitFor(() => expect(google.acknowledged).toHaveLength(5));
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('finds a new thermostat', async () => {
      const nest = await createLive();
      google.devices.push({ ...google.devices[0], name: deviceName('new') });
      google.sendEvent({
        timestamp: new Date().toISOString(),
        relationUpdate: { type: 'CREATED' },
      });
      await waitFor(() => expect(events).toEqual([{ type: 'devices' }]));
      expect(await nest.listDevices()).toHaveLength(2);
    });

    it('relies on events only after the first one', async () => {
      const nest = await createLive({ stateMs: 20 });
      const pause = () => new Promise(resolve => setTimeout(resolve, 40));
      // From before the start, so it doesn't say that events come in now.
      google.sendEvent(eventOf(setpoint(12), -60_000));
      await waitFor(() => expect(google.acknowledged).toHaveLength(1));
      await pause();
      // Nobody asked, so nothing is read.
      expect(google.count('list')).toBe(1);

      google.setTraits(setpoint(15));
      expect(await nest.getState(DEVICE_ID)).toMatchObject({ heatCelsius: 15 });
      expect(google.count('list')).toBe(2);
      expect(logger.info.mock.calls).toEqual([
        [expect.stringMatching(/^Waiting for the first Nest event/)],
      ]);

      // Something changed that no event told about, so it is read once more.
      await pause();
      google.setTraits({ ...setpoint(16), [TRAITS.humidity]: HUMID });
      google.sendEvent(eventOf(setpoint(16)));
      await waitFor(() => expect(google.count('list')).toBe(3));
      await waitFor(async () =>
        expect(await nest.getState(DEVICE_ID)).toMatchObject({
          heatCelsius: 16,
          humidityPercent: 55,
        }),
      );
      expect(logger.info).toHaveBeenLastCalledWith('Nest events come in');

      await pause();
      await nest.getState(DEVICE_ID);
      expect(google.count('list')).toBe(3);
    });

    it('reads everything again after events were gone', async () => {
      const nest = await createLive();
      google.sendEvent(eventOf({ [TRAITS.humidity]: HUMID }));
      await waitFor(() =>
        expect(logger.info).toHaveBeenCalledWith('Nest events come in'),
      );
      google.setTraits(setpoint(15));
      google.answers.pull = Array(3).fill({ status: 503 });
      await waitFor(() =>
        expect(logger.info).toHaveBeenCalledWith('Nest events come in again'),
      );
      expect(await nest.getState(DEVICE_ID)).toMatchObject({ heatCelsius: 15 });
      expect(google.count('list')).toBe(2);
      expect(logger.warn).toHaveBeenCalledTimes(1);
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringMatching(/states can be old: .*status 503/),
      );
    });
  });

  it('stops', async () => {
    const nest = await createLive();
    nest.stop();
    await expect(nest.listDevices()).rejects.toThrow(/has stopped/);
    await new Promise(resolve => setTimeout(resolve, 30));
    const { length } = google.requests;
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(google.requests).toHaveLength(length);
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
