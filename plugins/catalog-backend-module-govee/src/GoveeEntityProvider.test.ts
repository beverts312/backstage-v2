import { mockServices } from '@backstage/backend-test-utils';
import {
  Entity,
  entityEnvelopeSchemaValidator,
  resourceEntityV1alpha1Validator,
} from '@backstage/catalog-model';
import {
  GoveeEvent,
  GoveeLight,
  isGoveeLight,
} from '@beverts312/backstage-plugin-govee-common';
import {
  createGoveeService,
  GoveeRateLimitError,
  GoveeService,
} from '@beverts312/backstage-plugin-govee-node';
import {
  FAKE_GOVEE,
  FakeGovee,
  RunningFakeGovee,
} from '@beverts312/backstage-plugin-govee-node/testUtils';
import { ConfigReader } from '@backstage/config';
import { ServiceUnavailableError } from '@backstage/errors';
import { GoveeEntityProvider } from './GoveeEntityProvider';

const LIGHT: GoveeLight = {
  deviceId: FAKE_GOVEE.colorLight,
  name: 'TV backlight',
  model: 'H6199',
  capabilities: { brightness: true, color: true },
};

describe('GoveeEntityProvider', () => {
  const logger = mockServices.logger.mock();

  async function connect(govee: GoveeService) {
    let scheduled!: () => unknown;
    const provider = new GoveeEntityProvider({
      govee,
      logger,
      owner: 'group:default/home',
      taskRunner: {
        run: async ({ fn }) => {
          scheduled = fn as () => unknown;
        },
      },
    });
    const applyMutation = jest.fn(async (_mutation: any) => {});
    await provider.connect({ applyMutation, refresh: async () => {} });
    // This waits for the one at startup.
    await provider.sync();
    const entities = (): Entity[] =>
      applyMutation.mock.lastCall![0].entities.map((item: any) => item.entity);
    return { applyMutation, entities, provider, run: () => scheduled() };
  }

  describe('with the fake Govee', () => {
    let fake: FakeGovee;
    let cloud: RunningFakeGovee;
    let govee: ReturnType<typeof createGoveeService>;
    beforeEach(async () => {
      fake = new FakeGovee();
      cloud = await fake.listen();
      govee = createGoveeService({
        config: new ConfigReader({
          govee: { apiKey: FAKE_GOVEE.apiKey, apiUrl: cloud.url },
        }),
        logger,
      });
    });
    afterEach(async () => {
      govee.stop();
      await cloud.close();
    });

    it('provides a valid entity for each light', async () => {
      const { applyMutation, entities } = await connect(govee);
      const [mutation] = applyMutation.mock.lastCall!;
      expect(mutation.type).toBe('full');
      expect(mutation.entities[0].locationKey).toBe('govee');
      expect(entities().map(({ metadata }) => metadata.title)).toEqual([
        'TV backlight',
        'Reading lamp',
        'Hallway',
        'Garden lights',
      ]);
      const validate = entityEnvelopeSchemaValidator();
      for (const entity of entities()) {
        expect(() => validate(entity)).not.toThrow();
        expect(await resourceEntityV1alpha1Validator.check(entity)).toBe(true);
        expect(isGoveeLight(entity)).toBe(true);
      }
      expect(entities()[0]).toEqual({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Resource',
        metadata: {
          name: 'govee-light-aabbccddeeff0001',
          title: 'TV backlight',
          description: 'Govee H6199',
          annotations: {
            'backstage.io/managed-by-location': 'govee:cloud',
            'backstage.io/managed-by-origin-location': 'govee:cloud',
            'govee.beverts312.io/device-id': FAKE_GOVEE.colorLight,
            'govee.beverts312.io/model': 'H6199',
          },
        },
        spec: { type: 'govee-light', owner: 'group:default/home' },
      });
    });

    it('writes nothing when a light is used', async () => {
      const { applyMutation } = await connect(govee);
      applyMutation.mockClear();
      const onEvent = jest.fn();
      govee.subscribe(onEvent);
      await govee.setState(FAKE_GOVEE.colorLight, { on: false });
      expect(onEvent).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'state' }),
      );
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(applyMutation).not.toHaveBeenCalled();
    });
  });

  describe('when the list changes', () => {
    const listLights = jest.fn<Promise<GoveeLight[]>, []>();
    let emit: (event: GoveeEvent) => void;
    const unsubscribe = jest.fn();
    const start = async () => {
      listLights.mockReset().mockResolvedValue([LIGHT]);
      const context = await connect({
        listLights,
        subscribe: (listener: typeof emit) => {
          emit = listener;
          return unsubscribe;
        },
      } as Partial<GoveeService> as GoveeService);
      context.applyMutation.mockClear();
      return context;
    };

    it('keeps the ref of a light that is renamed', async () => {
      const { applyMutation, entities, run } = await start();
      listLights.mockResolvedValue([{ ...LIGHT, name: 'Television' }]);
      await run();
      expect(applyMutation).toHaveBeenCalledTimes(1);
      expect(entities()[0].metadata).toMatchObject({
        name: 'govee-light-aabbccddeeff0001',
        title: 'Television',
      });
    });

    it('follows when something else notices', async () => {
      const { applyMutation, provider } = await start();
      emit({ type: 'lights' });
      await new Promise(resolve => setTimeout(resolve, 5));
      expect(applyMutation).toHaveBeenCalledTimes(1);
      provider.stop();
      expect(unsubscribe).toHaveBeenCalled();
    });

    it.each([
      ['is unreachable', new ServiceUnavailableError('down')],
      ['had too many requests', new GoveeRateLimitError('wait')],
    ])('keeps the entities while Govee %s', async (_, error) => {
      const { applyMutation, run } = await start();
      listLights.mockRejectedValueOnce(error);
      await run();
      expect(applyMutation).not.toHaveBeenCalled();
      await run();
      expect(applyMutation).toHaveBeenCalledTimes(1);
    });

    it('keeps the entities if there are suddenly no lights', async () => {
      const { applyMutation, run } = await start();
      listLights.mockResolvedValueOnce([]);
      await run();
      expect(applyMutation).not.toHaveBeenCalled();
    });

    it('tries again after a failed write', async () => {
      const { applyMutation, run } = await start();
      applyMutation.mockRejectedValueOnce(new Error('database'));
      await expect(run()).rejects.toThrow('database');
      await run();
      expect(applyMutation).toHaveBeenCalledTimes(2);
    });
  });
});
