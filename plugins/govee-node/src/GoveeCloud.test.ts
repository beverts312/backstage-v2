import { mockServices } from '@backstage/backend-test-utils';
import { GoveeEvent } from '@beverts312/backstage-plugin-govee-common';
import { StubGovee } from './__testUtils__/StubGovee';
import { GoveeCloud } from './GoveeCloud';
import { GoveeLimits } from './limits';
import { FAKE_GOVEE } from './testUtils';

const {
  apiKey: API_KEY,
  colorLight: COLOR,
  whiteLight: WHITE,
  cloudLight,
  offlineLight,
} = FAKE_GOVEE;

const FAST: Partial<GoveeLimits> = {
  light: { perSecond: 1000, burst: 100 },
  account: { perSecond: 1000, burst: 100 },
  retryMs: 1,
};

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(r => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('GoveeCloud', () => {
  let stub: StubGovee;
  let url: string;
  let clouds: GoveeCloud[];
  let events: GoveeEvent[];
  const logger = mockServices.logger.mock();

  beforeEach(async () => {
    jest.clearAllMocks();
    stub = new StubGovee();
    url = await stub.start();
    clouds = [];
    events = [];
  });
  afterEach(async () => {
    clouds.forEach(cloud => cloud.stop());
    await stub.stop();
  });

  function create(limits: Partial<GoveeLimits> = {}, apiUrl = url) {
    const cloud = new GoveeCloud({
      config: { apiKey: API_KEY, apiUrl },
      logger,
      emit: event => events.push(event),
      limits: { ...FAST, ...limits },
    });
    clouds.push(cloud);
    return cloud;
  }
  const until = async (check: () => boolean) => {
    while (!check()) {
      await new Promise(resolve => setTimeout(resolve, 2));
    }
  };

  describe('lights', () => {
    it('lists the lights and what they can do, and nothing else', async () => {
      const color = {
        brightness: true,
        color: true,
        temperature: { min: 2000, max: 9000 },
      };
      const light = (
        deviceId: string,
        model: string,
        name: string,
        capabilities: object = color,
      ) => ({ deviceId, model, name, capabilities });
      expect(await create().listLights()).toEqual([
        light(COLOR, 'H6199', 'TV backlight'),
        light(cloudLight, 'H6008', 'Reading lamp'),
        light(WHITE, 'H6000', 'Hallway', { brightness: true, color: false }),
        light(offlineLight, 'H7021', 'Garden lights'),
      ]);
      expect(logger.info).toHaveBeenCalledTimes(1);
      expect(logger.info).toHaveBeenCalledWith(
        expect.stringContaining("'Bluetooth only' (H6001)"),
      );
      expect(stub.requests[0].apiKey).toBe(API_KEY);
    });

    it('asks for nothing by itself', async () => {
      create({ lightsMs: 1, stateMs: 1, statesPerDay: 1e12 });
      await new Promise(resolve => setTimeout(resolve, 30));
      expect(stub.requests).toEqual([]);
    });

    it('shares one request, and keeps the list', async () => {
      const cloud = create();
      await Promise.all([cloud.listLights(), cloud.listLights()]);
      await cloud.listLights();
      expect(stub.count('/user/devices')).toBe(1);
    });

    it('notices a rename', async () => {
      const cloud = create({ lightsMs: 0 });
      await cloud.listLights();
      await cloud.listLights();
      expect(events).toEqual([]);
      stub.rename(COLOR, 'Television');
      expect((await cloud.listLights())[0].name).toBe('Television');
      expect(events).toEqual([{ type: 'lights' }]);
    });

    it('keeps using a light it knows while the list is not available', async () => {
      const cloud = create({ lightsMs: 0 });
      await cloud.getState(COLOR);
      stub.answers = [{ status: 500 }];
      await expect(cloud.listLights()).rejects.toMatchObject({
        name: 'ServiceUnavailableError',
      });
      expect((await cloud.getState(COLOR)).on).toBe(true);
    });

    it('does not know other lights', async () => {
      await expect(create().getState('nope')).rejects.toMatchObject({
        name: 'NotFoundError',
      });
    });
  });

  describe('state', () => {
    it('reads the state', async () => {
      const cloud = create();
      expect(await cloud.getState(COLOR)).toEqual({
        on: true,
        brightness: 50,
        color: '#ff0000',
        reachable: true,
      });
      expect(await cloud.getState(WHITE)).toEqual({
        on: false,
        brightness: 30,
        reachable: true,
      });
    });

    it('has no color while the light shows white', async () => {
      expect(await create().getState(cloudLight)).toEqual({
        on: true,
        brightness: 80,
        temperature: 2700,
        reachable: true,
      });
    });

    it('copes with values that Govee does not know', async () => {
      stub.forget(COLOR);
      stub.setOnline(COLOR, false);
      expect(await create().getState(COLOR)).toEqual({
        on: false,
        reachable: false,
      });
    });

    it('shares and keeps a state', async () => {
      const cloud = create();
      await Promise.all([cloud.getState(COLOR), cloud.getState(COLOR)]);
      await cloud.getState(COLOR);
      expect(stub.count('/device/state')).toBe(1);
    });

    it('notices a change made elsewhere', async () => {
      const cloud = create({ stateMs: 0, statesPerDay: 1e12 });
      await cloud.getState(COLOR);
      await cloud.getState(COLOR);
      expect(events).toEqual([]);
      stub.changeLight(COLOR, { powerSwitch: 0 });
      expect((await cloud.getState(COLOR)).on).toBe(false);
      expect(events).toEqual([{ type: 'state', deviceIds: [COLOR] }]);
    });

    it('keeps states longer if there are many lights for the day', async () => {
      const cloud = create({ stateMs: 0, statesPerDay: 10 });
      await cloud.getState(COLOR);
      await cloud.getState(COLOR);
      expect(stub.count('/device/state')).toBe(1);
    });
  });

  describe('changes', () => {
    it.each([
      [{ on: false }, [['powerSwitch', 0]]],
      [{ on: true }, [['powerSwitch', 1]]],
      [{ brightness: 20 }, [['brightness', 20]]],
      [{ color: '#00FF00' }, [['colorRgb', 0x00ff00]]],
      [{ color: '#800000' }, [['colorRgb', 0xff0000]]],
      [{ temperature: 2700 }, [['colorTemperatureK', 2700]]],
      [{ temperature: 1500 }, [['colorTemperatureK', 2000]]],
      [
        { color: '#0000ff', brightness: 5 },
        [
          ['colorRgb', 0x0000ff],
          ['brightness', 5],
        ],
      ],
    ])('sends %j', async (change, commands) => {
      await create().setState(COLOR, change);
      expect(stub.sent()).toEqual(commands);
    });

    it('turns a light on before the rest', async () => {
      await create().setState(WHITE, { brightness: 100 });
      expect(stub.sent()).toEqual([
        ['powerSwitch', 1],
        ['brightness', 100],
      ]);
    });

    it('gives the new state without asking for it', async () => {
      const cloud = create();
      const state = await cloud.setState(COLOR, { temperature: 1500 });
      expect(state).toEqual({
        on: true,
        brightness: 50,
        temperature: 2000,
        reachable: true,
      });
      expect(await cloud.getState(COLOR)).toEqual(state);
      expect(stub.count('/device/state')).toBe(1);
      expect(events).toEqual([{ type: 'state', deviceIds: [COLOR] }]);
    });

    it('sends only the latest of the changes that have to wait', async () => {
      const cloud = create();
      await cloud.getState(COLOR);
      const gate = deferred();
      stub.gate = gate.promise;
      const changes = [cloud.setState(COLOR, { brightness: 1 })];
      await until(() => stub.sent().length === 1);
      for (let brightness = 2; brightness <= 20; brightness++) {
        changes.push(cloud.setState(COLOR, { brightness }));
      }
      changes.push(cloud.setState(COLOR, { color: '#00ff00' }));
      gate.resolve();
      const states = await Promise.all(changes);
      expect(stub.sent()).toEqual([
        ['brightness', 1],
        ['colorRgb', 0x00ff00],
        ['brightness', 20],
      ]);
      expect(states.at(-1)).toMatchObject({ brightness: 20, color: '#00ff00' });
    });

    it('is not undone by a state from before it', async () => {
      const cloud = create({ stateMs: 50, statesPerDay: 1e12 });
      await cloud.getState(COLOR);
      const control = deferred();
      stub.gate = control.promise;
      const change = cloud.setState(COLOR, { on: false });
      await until(() => stub.sent().length === 1);
      // What is known gets too old meanwhile, so this asks Govee, which does
      // not know about the change yet and is slow to answer.
      await new Promise(resolve => setTimeout(resolve, 60));
      stub.changeLight(COLOR, { powerSwitch: 1 });
      const state = deferred();
      stub.gate = state.promise;
      const read = cloud.getState(COLOR);
      await until(() => stub.count('/device/state') === 2);
      control.resolve();
      expect((await change).on).toBe(false);
      state.resolve();
      expect((await read).on).toBe(false);
      expect(events).toEqual([{ type: 'state', deviceIds: [COLOR] }]);
    });

    it('keeps to the limit for one light', async () => {
      const cloud = create({ light: { perSecond: 20, burst: 1 } });
      await cloud.getState(COLOR);
      const start = performance.now();
      await cloud.setState(COLOR, { color: '#00ff00', brightness: 5 });
      await cloud.setState(COLOR, { on: false });
      expect(performance.now() - start).toBeGreaterThanOrEqual(90);
    });

    it.each([
      [{ color: '#ff0000' }, 'does not support color'],
      [{ temperature: 2700 }, 'does not support temperature'],
      [{ brightness: 0 }, 'from 1 to 100'],
    ])('rejects %j for a white light', async (change, message) => {
      await expect(create().setState(WHITE, change)).rejects.toMatchObject({
        name: 'InputError',
        message: expect.stringContaining(message),
      });
      expect(stub.sent()).toEqual([]);
    });

    it.each([
      { code: 400, msg: 'device offline' },
      {
        code: 200,
        capability: {
          state: { status: 'failure', errorMsg: 'device offline' },
        },
      },
    ])('says why Govee refused, and asks for the state again', async body => {
      const cloud = create();
      await cloud.getState(COLOR);
      stub.answers = [{ body }];
      await expect(cloud.setState(COLOR, { on: false })).rejects.toMatchObject({
        name: 'GoveeCommandError',
        message: 'Govee refused the change: device offline',
      });
      expect((await cloud.getState(COLOR)).on).toBe(true);
      expect(stub.count('/device/state')).toBe(2);
    });
  });

  describe('when Govee has problems', () => {
    it('refuses to change a light without a connection', async () => {
      const cloud = create();
      expect((await cloud.getState(offlineLight)).reachable).toBe(false);
      await expect(
        cloud.setState(offlineLight, { on: false }),
      ).rejects.toMatchObject({
        name: 'GoveeCommandError',
        message: 'Govee refused the change: Device is offline',
      });
    });

    const unavailable = (message: string) => ({
      name: 'ServiceUnavailableError',
      message: expect.stringContaining(message),
    });

    it.each([
      [{ status: 401, body: '' }, 'refused the API key'],
      [{ body: { code: 401, message: 'x' } }, 'refused the API key'],
      [{ status: 500, body: 'oops' }, 'status 500'],
      [{ body: '<html>' }, 'not what Govee sends'],
      [{ body: { code: 200 } }, 'not what Govee sends'],
      [{ body: { code: 404, msg: 'not found' } }, 'not found'],
      [
        { status: 302, headers: { location: 'https://example.com' } },
        'redirect',
      ],
    ])('explains %j', async (answer, message) => {
      stub.answers = [answer];
      await expect(create().listLights()).rejects.toMatchObject(
        unavailable(message),
      );
    });

    it('explains that it cannot be reached or is too slow', async () => {
      await expect(
        create({}, 'http://127.0.0.1:1').listLights(),
      ).rejects.toMatchObject(unavailable("Could not use Govee's cloud"));
      const gate = deferred();
      stub.gate = gate.promise;
      await expect(
        create({ requestTimeoutMs: 20 }).listLights(),
      ).rejects.toMatchObject(unavailable('did not answer in time'));
      gate.resolve();
    });

    it('tries again later when there were too many requests', async () => {
      stub.answers = [
        { status: 429, headers: { 'retry-after': '0' } },
        { body: { code: 429, msg: 'too many request' } },
      ];
      expect(await create().listLights()).toHaveLength(4);
      expect(stub.requests).toHaveLength(3);
    });

    it('leaves Govee alone for as long as it says', async () => {
      const cloud = create();
      await cloud.getState(COLOR);
      stub.answers = [{ status: 429, headers: { 'retry-after': '3600' } }];
      const limited = {
        name: 'GoveeRateLimitError',
        message: expect.stringContaining('Try again in 3600 seconds'),
      };
      await expect(cloud.setState(COLOR, { on: false })).rejects.toMatchObject(
        limited,
      );
      const { length } = stub.requests;
      await expect(cloud.setState(COLOR, { on: false })).rejects.toMatchObject({
        name: 'GoveeRateLimitError',
      });
      expect(stub.requests).toHaveLength(length);
    });

    it('gives up when it keeps getting too many', async () => {
      stub.answers = Array(9).fill({ status: 429 });
      const cloud = create();
      await expect(cloud.listLights()).rejects.toMatchObject({
        name: 'GoveeRateLimitError',
      });
      expect(stub.requests).toHaveLength(4);
      await expect(cloud.listLights()).rejects.toThrow(/Try again/);
      expect(stub.requests).toHaveLength(4);
    });

    it('never tells the API key', async () => {
      const failures = [
        { status: 401 },
        { status: 500, body: API_KEY },
        { body: API_KEY },
      ];
      for (const answer of failures) {
        stub.answers = [answer];
        const error = await create()
          .listLights()
          .catch(e => e);
        expect(`${error.stack}${JSON.stringify(error)}`).not.toContain(API_KEY);
      }
      expect(JSON.stringify(logger.info.mock.calls)).not.toContain(API_KEY);
    });

    it('stops, also while waiting', async () => {
      const cloud = create({ light: { perSecond: 0.01, burst: 1 } });
      await cloud.setState(COLOR, { on: false });
      const failure = cloud.setState(COLOR, { on: true }).catch(e => e);
      await new Promise(resolve => setTimeout(resolve, 5));
      cloud.stop();
      expect(await failure).toMatchObject(unavailable('has stopped'));
      await expect(cloud.listLights()).rejects.toMatchObject(
        unavailable('has stopped'),
      );
    });
  });
});
