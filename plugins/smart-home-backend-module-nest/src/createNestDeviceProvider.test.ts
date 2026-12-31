import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { ServiceUnavailableError } from '@backstage/errors';
import {
  createNestService,
  NestRateLimitError,
} from '@beverts312/backstage-plugin-nest-node';
import {
  FAKE_NEST,
  FakeNest,
  RunningFakeNest,
} from '@beverts312/backstage-plugin-nest-node/testUtils';
import { DeviceProviderEvent } from '@beverts312/backstage-plugin-smart-home-node';
import { createNestDeviceProvider } from './createNestDeviceProvider';

const { heatCool, heatOnly, offline } = FAKE_NEST;

describe('createNestDeviceProvider', () => {
  const logger = mockServices.logger.mock();
  let fake: FakeNest;
  let google: RunningFakeNest;
  let nest: ReturnType<typeof createNestService>;

  beforeEach(async () => {
    fake = new FakeNest({ rateLimit: false, eventDelayMs: 0, pullWaitMs: 50 });
    google = await fake.listen();
    const { projectId, clientId, clientSecret, refreshToken, subscription } =
      FAKE_NEST;
    nest = createNestService({
      config: new ConfigReader({
        nest: {
          projectId,
          clientId,
          clientSecret,
          refreshToken,
          events: { subscription },
          limits: { minCelsius: 12, maxCelsius: 25 },
          apiUrl: google.url,
        },
      }),
      logger,
    });
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    nest.stop();
    await google.close();
  });
  const create = () => createNestDeviceProvider({ logger, nest });

  it('gives thermostats, which are sensors too, and their state', async () => {
    const provider = create();
    const devices = await provider.listDevices();
    expect(devices.map(({ name }) => name)).toEqual([
      'Living room',
      'Upstairs',
      'Garage',
    ]);
    expect(devices[1]).toEqual({
      deviceId: heatOnly,
      name: 'Upstairs',
      type: 'thermostat',
      capabilities: {
        thermostat: {
          scale: 'celsius',
          modes: ['heat', 'off'],
          eco: true,
          limits: { minCelsius: 12, maxCelsius: 25 },
        },
        sensor: { measures: ['temperature', 'humidity'] },
      },
      roomHint: 'Bedroom',
    });
    const states = await provider.getStates([heatOnly, offline, 'other']);
    expect(states.get(heatOnly)).toEqual({
      reachable: true,
      thermostat: expect.objectContaining({
        mode: 'heat',
        heatCelsius: 20,
        temperatureCelsius: 20.5,
      }),
    });
    expect(states.get(offline)).toMatchObject({ reachable: false });
    expect(states.get('other')).toMatchObject({ name: 'NotFoundError' });
  });

  it('sets a temperature within nest.limits', async () => {
    const provider = create();
    await expect(
      provider.setState!(heatOnly, { thermostat: { heatCelsius: 21 } }),
    ).resolves.toMatchObject({
      reachable: true,
      thermostat: { heatCelsius: 21 },
    });
    await expect(
      provider.setState!(heatOnly, { thermostat: { heatCelsius: 26 } }),
    ).rejects.toThrow('Temperatures must be from 12 to 25 °C');
    await expect(
      provider.setState!(heatOnly, { switch: { on: true } }),
    ).rejects.toThrow('Nest only has thermostats');
  });

  it('gives readings only with the time that they are from', async () => {
    const observedAt = expect.any(String);
    const readings = await create().readings!.getKnownReadings();
    expect(readings.get(heatOnly)).toEqual({
      reachable: true,
      readings: {
        temperature: { value: 20.5, observedAt },
        humidity: { value: 41, observedAt },
      },
    });
    // It was never online, so nobody knows from when its readings are.
    expect(readings.get(offline)).toEqual({ reachable: false, readings: {} });
  });

  it('tells of changes to the state, with the readings', async () => {
    const provider = create();
    await provider.listDevices();
    const events: DeviceProviderEvent[] = [];
    const both = new Promise<void>(resolve => {
      const stop = provider.subscribe!(event => {
        events.push(event);
        if (event.type === 'readings') {
          stop();
          resolve();
        }
      });
    });
    fake.changeThermostat(heatCool, { ambientTemperatureCelsius: 25 });
    await both;
    expect(events[0]).toEqual({
      type: 'state',
      deviceIds: [heatCool],
      capabilities: ['thermostat'],
    });
    const [, pushed] = events;
    const readings = pushed.type === 'readings' && [...pushed.readings];
    expect(readings).toEqual([
      [
        heatCool,
        expect.objectContaining({
          readings: expect.objectContaining({
            temperature: { value: 25, observedAt: expect.any(String) },
          }),
        }),
      ],
    ]);
  });

  it('says why something failed, unless that is only for the log', async () => {
    const provider = create();
    expect(provider.getStatus()).toBe('ok');
    const list = jest.spyOn(nest, 'listDevices');
    list.mockRejectedValueOnce(new NestRateLimitError('Too many requests'));
    await expect(provider.listDevices()).rejects.toMatchObject({
      name: 'DeviceError',
      status: 429,
      message: 'Too many requests',
    });
    expect(provider.getStatus()).toBe('unavailable');
    list.mockRejectedValueOnce(new ServiceUnavailableError('secret'));
    await expect(provider.listDevices()).rejects.toMatchObject({
      name: 'ServiceUnavailableError',
    });
    await provider.listDevices();
    expect(provider.getStatus()).toBe('ok');
  });
});
