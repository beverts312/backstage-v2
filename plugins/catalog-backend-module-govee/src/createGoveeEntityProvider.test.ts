import { mockServices } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { ServiceUnavailableError } from '@backstage/errors';
import {
  createGoveeService,
  GoveeRateLimitError,
} from '@beverts312/backstage-plugin-govee-node';
import {
  FAKE_GOVEE,
  FakeGovee,
  RunningFakeGovee,
} from '@beverts312/backstage-plugin-govee-node/testUtils';
import { createGoveeEntityProvider } from './createGoveeEntityProvider';

// What all vendors have in common is tested in smart-home-node.
describe('createGoveeEntityProvider', () => {
  let cloud: RunningFakeGovee;
  let govee: ReturnType<typeof createGoveeService>;
  beforeEach(async () => {
    cloud = await new FakeGovee().listen();
    govee = createGoveeService({
      config: new ConfigReader({
        govee: { apiKey: FAKE_GOVEE.apiKey, apiUrl: cloud.url },
      }),
      logger: mockServices.logger.mock(),
    });
  });
  afterEach(async () => {
    govee.stop();
    await cloud.close();
  });

  async function connect() {
    const logger = mockServices.logger.mock();
    logger.child.mockReturnValue(logger);
    const provider = createGoveeEntityProvider({
      govee,
      logger,
      owner: 'group:default/home',
      taskRunner: { run: async () => {} },
    });
    const applyMutation = jest.fn(async (_mutation: any) => {});
    await provider.connect({ applyMutation, refresh: async () => {} });
    await provider.sync();
    const entities = (): Entity[] =>
      applyMutation.mock.lastCall![0].entities.map((item: any) => item.entity);
    return { applyMutation, entities, provider };
  }

  it('provides a device for each light', async () => {
    const { entities, provider } = await connect();
    // By this name, the entities of before are replaced.
    expect(provider.getProviderName()).toBe('govee');
    expect(entities().map(({ metadata }) => metadata.title)).toEqual([
      'TV backlight',
      'Reading lamp',
      'Hallway',
      'Garden lights',
    ]);
    expect(entities()[0]).toEqual({
      apiVersion: 'smart-home.beverts312.io/v1alpha1',
      kind: 'Device',
      metadata: {
        name: 'govee-light-aabbccddeeff0001',
        title: 'TV backlight',
        description: 'Govee H6199',
        annotations: {
          'backstage.io/managed-by-location': 'govee:cloud',
          'backstage.io/managed-by-origin-location': 'govee:cloud',
          'smart-home.beverts312.io/bluetooth-mac': 'CC:DD:EE:FF:00:01',
        },
      },
      spec: {
        type: 'light',
        owner: 'group:default/home',
        provider: 'govee',
        deviceId: FAKE_GOVEE.colorLight,
        vendor: 'Govee',
        model: 'H6199',
        capabilities: ['light'],
      },
    });
    provider.stop();
  });

  it('writes nothing when a light is used', async () => {
    const { applyMutation, provider } = await connect();
    applyMutation.mockClear();
    const onEvent = jest.fn();
    govee.subscribe(onEvent);
    await govee.setState(FAKE_GOVEE.colorLight, { on: false });
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'state' }),
    );
    await new Promise(resolve => {
      setTimeout(resolve, 20);
    });
    expect(applyMutation).not.toHaveBeenCalled();
    provider.stop();
  });

  it.each([
    ['is unreachable', new ServiceUnavailableError('down')],
    ['had too many requests', new GoveeRateLimitError('wait')],
  ])('keeps the entities while Govee %s', async (_, error) => {
    const { applyMutation, provider } = await connect();
    applyMutation.mockClear();
    jest.spyOn(govee, 'listLights').mockRejectedValueOnce(error);
    await provider.sync();
    expect(applyMutation).not.toHaveBeenCalled();
    await provider.sync();
    expect(applyMutation).toHaveBeenCalledTimes(1);
    provider.stop();
  });
});
