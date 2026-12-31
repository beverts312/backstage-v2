import { mockServices } from '@backstage/backend-test-utils';
import { ThermostatChange } from '@beverts312/backstage-plugin-smart-home-common';
import recordedEvent from '../../docs/official-api/event-target-changed.json';
import recordedList from '../../docs/official-api/devices-list.json';
import { NestHome } from '../NestHome';
import { FAKE_NEST, FakeNest, FakeNestOptions } from '../testUtils';
import { NestEvent } from '../types';

const { heatCool, heatOnly, offline, camera } = FAKE_NEST;
const SETPOINT = 'ThermostatTemperatureSetpoint';

describe('FakeNest', () => {
  let fake: FakeNest;
  let url: string;
  let close: Array<() => unknown>;

  beforeEach(() => {
    close = [];
  });
  afterEach(async () => {
    for (const stop of close.reverse()) {
      await stop();
    }
  });

  async function start(options: FakeNestOptions = {}) {
    fake = new FakeNest({ eventDelayMs: 0, pullWaitMs: 50, ...options });
    const running = await fake.listen();
    close.push(running.close);
    url = running.url;
  }

  async function send(
    path: string,
    body?: object,
    token = 'fake-access-token',
  ) {
    const response = await fetch(`${url}/v1/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${token}` },
      ...(body && { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  }
  const list = () => send('enterprises/fake-project/devices');
  const execute = (id: string, command: string, params: object) =>
    send(`enterprises/fake-project/devices/${id}:executeCommand`, {
      command: `sdm.devices.commands.${command}`,
      params,
    });
  async function pull() {
    const { body } = await send(`${FAKE_NEST.subscription}:pull`, {
      maxMessages: 10,
    });
    const messages: any[] = body.receivedMessages ?? [];
    return messages.map(({ ackId, message }) => ({
      ackId,
      event: JSON.parse(Buffer.from(message.data, 'base64').toString()),
    }));
  }

  describe('like Google', () => {
    it('has a thermostat like the recorded one', async () => {
      await start();
      const { body } = await list();
      expect(body.devices).toHaveLength(4);
      expect(body.devices[0].traits).toEqual(recordedList.devices[0].traits);
    });

    it('needs the sign-in', async () => {
      await start();
      const devices = 'enterprises/fake-project/devices';
      expect((await send(devices, undefined, 'other')).status).toBe(401);
      const signIn = async (change: object) => {
        const response = await fetch(`${url}/token`, {
          method: 'POST',
          body: new URLSearchParams({
            client_id: FAKE_NEST.clientId,
            client_secret: FAKE_NEST.clientSecret,
            refresh_token: FAKE_NEST.refreshToken,
            ...change,
          }),
        });
        return response.json();
      };
      expect(await signIn({})).toMatchObject({
        access_token: FAKE_NEST.accessToken,
      });
      expect(await signIn({ client_secret: 'x' })).toEqual({
        error: 'invalid_client',
      });
      expect(await signIn({ refresh_token: 'x' })).toEqual({
        error: 'invalid_grant',
      });
      fake.revokeSignIn();
      expect(await signIn({})).toEqual({ error: 'invalid_grant' });
      expect((await list()).status).toBe(401);
    });

    it('sends events like the recorded one, once devices were listed', async () => {
      await start();
      await execute(heatCool, `${SETPOINT}.SetRange`, {
        heatCelsius: 18,
        coolCelsius: 24.011658,
      });
      expect(await pull()).toEqual([]);
      await list();
      const { traits } = recordedEvent.resourceUpdate;
      await execute(
        heatCool,
        `${SETPOINT}.SetRange`,
        traits[`sdm.devices.traits.${SETPOINT}`],
      );
      const [{ event }] = await pull();
      expect(event.resourceUpdate.traits).toEqual(traits);
      expect(Date.parse(event.timestamp)).toBeLessThanOrEqual(Date.now());
    });

    it('gives a message until it is acknowledged', async () => {
      await start();
      await list();
      fake.rename(heatOnly, 'Attic');
      const now = jest.spyOn(performance, 'now');
      try {
        const [{ ackId }] = await pull();
        expect(await pull()).toEqual([]);
        const later = performance.now() + 11_000;
        now.mockReturnValue(later);
        expect(await pull()).toMatchObject([{ ackId }]);
        await send(`${FAKE_NEST.subscription}:acknowledge`, {
          ackIds: [ackId],
        });
        now.mockRestore();
        expect((fake as any).messages).toEqual([]);
      } finally {
        now.mockRestore();
      }
    });

    it.each([
      ['MANUAL_ECO', `${SETPOINT}.SetHeat`, { heatCelsius: 20 }, heatOnly],
      ['current thermostat mode', `${SETPOINT}.SetHeat`, {}, heatCool],
      [
        'greater than heat',
        `${SETPOINT}.SetRange`,
        { heatCelsius: 20, coolCelsius: 20 },
        heatCool,
      ],
      ['must be a number', `${SETPOINT}.SetRange`, {}, heatCool],
      ['Mode not', 'ThermostatMode.SetMode', { mode: 'COOL' }, heatOnly],
      ['Command not supported', 'Fan.SetTimer', {}, heatCool],
      ['Command not supported', 'ThermostatMode.SetMode', {}, camera],
      ['offline', 'ThermostatMode.SetMode', { mode: 'HEAT' }, offline],
    ])('says "%s"', async (message, command, params, id) => {
      await start();
      fake.changeThermostat(heatOnly, { eco: 'MANUAL_ECO' });
      // It has no connection to refuse it for.
      if (id === camera) fake.setOnline(camera, true);
      expect(await execute(id, command, params)).toEqual({
        status: 400,
        body: {
          error: expect.objectContaining({
            message: expect.stringContaining(message),
          }),
        },
      });
      expect(fake.commands).toEqual([]);
    });

    it('refuses requests that come too fast', async () => {
      await start();
      const count = async (request: () => Promise<{ status: number }>) => {
        const answers = await Promise.all(Array.from({ length: 9 }, request));
        return answers.filter(({ status }) => status === 429).length;
      };
      expect(await count(list)).toBe(3);
      expect(
        await count(() =>
          execute(heatOnly, 'ThermostatMode.SetMode', { mode: 'OFF' }),
        ),
      ).toBe(3);
    });
  });

  describe('with the service', () => {
    let home: NestHome;
    let events: NestEvent[];

    async function connect(options?: FakeNestOptions) {
      await start(options);
      events = [];
      home = new NestHome({
        config: {
          projectId: FAKE_NEST.projectId,
          clientId: FAKE_NEST.clientId,
          clientSecret: FAKE_NEST.clientSecret,
          refreshToken: FAKE_NEST.refreshToken,
          events: { subscription: FAKE_NEST.subscription },
          limits: { minCelsius: 10, maxCelsius: 30 },
          apiUrl: url,
        },
        logger: mockServices.logger.mock(),
        emit: event => events.push(event),
        limits: { pullMs: 10 },
      });
      close.push(() => home.stop());
      home.start();
      await home.listDevices();
    }

    async function nextEvent() {
      const end = performance.now() + 3_000;
      while (!events.length && performance.now() < end) {
        await new Promise(resolve => setTimeout(resolve, 5));
      }
      return events.shift();
    }

    it('has thermostats of every kind', async () => {
      await connect();
      expect(await home.listDevices()).toMatchObject([
        { deviceId: heatCool, name: 'Living room', scale: 'fahrenheit' },
        {
          deviceId: heatOnly,
          name: 'Upstairs',
          scale: 'celsius',
          modes: ['heat', 'off'],
        },
        { deviceId: offline, name: 'Garage' },
      ]);
      expect(await home.getState(offline)).toMatchObject({ reachable: false });
    });

    it('does what is asked', async () => {
      await connect();
      const change: ThermostatChange = {
        mode: 'heat',
        heatCelsius: 21,
      };
      await home.setState(heatCool, { eco: true });
      expect(await home.getState(heatCool)).toMatchObject({
        eco: true,
        heatCelsius: 9.9953,
      });
      await home.setState(heatCool, { eco: false, ...change });
      expect(fake.commands.map(({ command }) => command)).toEqual([
        'ThermostatEco.SetMode',
        'ThermostatEco.SetMode',
        'ThermostatMode.SetMode',
        `${SETPOINT}.SetHeat`,
      ]);
      const end = performance.now() + 3_000;
      while (
        (await home.getState(heatCool)).hvac !== 'heating' &&
        performance.now() < end
      ) {
        await new Promise(resolve => setTimeout(resolve, 5));
      }
      expect(await home.getState(heatCool)).toMatchObject({
        ...change,
        eco: false,
        hvac: 'heating',
      });
    });

    it('tells about what is done elsewhere', async () => {
      await connect();
      fake.changeThermostat(heatOnly, { ambientTemperatureCelsius: 15 });
      expect(await nextEvent()).toEqual({
        type: 'state',
        deviceIds: [heatOnly],
      });
      expect(await home.getState(heatOnly)).toMatchObject({
        temperatureCelsius: 15,
        hvac: 'heating',
      });
      fake.rename(heatOnly, 'Attic');
      expect(await nextEvent()).toEqual({ type: 'devices' });
      fake.setOnline(offline, true);
      expect(await nextEvent()).toMatchObject({ deviceIds: [offline] });
      fake.removeDevice(offline);
      expect(await nextEvent()).toEqual({ type: 'devices' });
      expect((await home.listDevices()).map(({ name }) => name)).toEqual([
        'Living room',
        'Attic',
      ]);
    });

    it('can have too many requests', async () => {
      await connect();
      fake.refuseRequests(1, { retryAfterSeconds: 7 });
      await expect(
        home.setState(heatOnly, { heatCelsius: 21 }),
      ).rejects.toThrow(/in 7 seconds/);
      expect(fake.commands).toEqual([]);
    });
  });
});
