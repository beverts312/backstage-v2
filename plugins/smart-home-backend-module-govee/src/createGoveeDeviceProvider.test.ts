import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { createGoveeService } from '@beverts312/backstage-plugin-govee-node';
import {
  FAKE_GOVEE,
  FakeGovee,
  RunningFakeGovee,
} from '@beverts312/backstage-plugin-govee-node/testUtils';
import { createGoveeDeviceProvider } from './createGoveeDeviceProvider';

const { colorLight, whiteLight, offlineLight } = FAKE_GOVEE;

describe('createGoveeDeviceProvider', () => {
  let fake: FakeGovee;
  let cloud: RunningFakeGovee;
  let govee: ReturnType<typeof createGoveeService>;
  let requests: string[];

  beforeEach(async () => {
    fake = new FakeGovee({ rateLimit: false, stateDelayMs: 0 });
    cloud = await fake.listen();
    requests = [];
    const { fetch } = global;
    jest.spyOn(global, 'fetch').mockImplementation((url, init) => {
      requests.push(String(url).replace(/.*\/api\/v1/, ''));
      return fetch(url, init);
    });
    govee = createGoveeService({
      config: new ConfigReader({
        govee: { apiKey: FAKE_GOVEE.apiKey, apiUrl: cloud.url },
      }),
      logger: mockServices.logger.mock(),
    });
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    govee.stop();
    await cloud.close();
  });

  it('gives lights and their state', async () => {
    const provider = createGoveeDeviceProvider(govee);
    const devices = await provider.listDevices();
    expect(devices[0]).toEqual({
      deviceId: colorLight,
      name: 'TV backlight',
      type: 'light',
      model: 'H6199',
      capabilities: {
        light: {
          brightness: true,
          color: true,
          temperature: { min: 2000, max: 9000 },
        },
      },
    });
    const states = await provider.getStates([whiteLight, offlineLight]);
    expect(states.get(whiteLight)).toMatchObject({
      reachable: true,
      light: { on: expect.any(Boolean) },
    });
    expect(states.get(offlineLight)).toMatchObject({ reachable: false });
    expect(states.get(whiteLight)).not.toHaveProperty('light.reachable');
  });

  it('asks Govee once, however many pages are open', async () => {
    const provider = createGoveeDeviceProvider(govee);
    const open = async () => {
      const ids = (await provider.listDevices()).map(each => each.deviceId);
      await provider.getStatus();
      await provider.getStates(ids);
    };
    await Promise.all([open(), open(), open()]);
    await open();
    expect(requests.filter(path => path === '/user/devices')).toHaveLength(1);
    expect(requests.filter(path => path === '/device/state')).toHaveLength(4);
    expect(requests).toHaveLength(5);
  });

  it('changes a light, and tells of it', async () => {
    const provider = createGoveeDeviceProvider(govee);
    const listener = jest.fn();
    const stop = provider.subscribe!(listener);
    await provider.getStates([colorLight]);
    await expect(
      provider.setState!(colorLight, {
        light: { on: true, brightness: 40, color: '#ff0000' },
      }),
    ).resolves.toEqual({
      reachable: true,
      light: { on: true, brightness: 40, color: '#ff0000' },
    });
    expect(listener).toHaveBeenCalledWith({
      type: 'state',
      deviceIds: [colorLight],
      capabilities: ['light'],
    });
    stop();
    await expect(
      provider.setState!(colorLight, { switch: { on: true } }),
    ).rejects.toThrow('Govee only has lights');
    await expect(
      provider.setState!(whiteLight, { light: { color: '#ff0000' } }),
    ).rejects.toMatchObject({ name: 'InputError' });
  });

  it('says when Govee had too many requests, and for which light', async () => {
    const provider = createGoveeDeviceProvider(govee);
    await provider.getStates([colorLight]);
    fake.refuseRequests(1, { retryAfterSeconds: 60 });
    const states = await provider.getStates([colorLight, whiteLight]);
    expect(states.get(colorLight)).toMatchObject({ reachable: true });
    expect(states.get(whiteLight)).toMatchObject({
      name: 'DeviceError',
      status: 429,
      message: expect.stringMatching(/too many requests. Try again in 60/),
    });
    await expect(
      provider.setState!(colorLight, { light: { on: false } }),
    ).rejects.toMatchObject({ name: 'DeviceError', status: 429 });
  });

  it('is not available until the list works again', async () => {
    const provider = createGoveeDeviceProvider(govee);
    fake.refuseRequests(1, { retryAfterSeconds: 9 });
    await expect(provider.listDevices()).rejects.toMatchObject({ status: 429 });
    expect(provider.getStatus()).toBe('unavailable');
    jest.spyOn(govee, 'listLights').mockResolvedValueOnce([]);
    await provider.listDevices();
    expect(provider.getStatus()).toBe('ok');
  });
});
