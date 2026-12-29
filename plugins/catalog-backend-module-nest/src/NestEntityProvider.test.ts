import { mockServices } from '@backstage/backend-test-utils';
import {
  Entity,
  entityEnvelopeSchemaValidator,
  resourceEntityV1alpha1Validator,
} from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { ServiceUnavailableError } from '@backstage/errors';
import {
  isNestThermostat,
  NestEvent,
  NestThermostat,
} from '@beverts312/backstage-plugin-nest-common';
import {
  createNestService,
  NestRateLimitError,
  NestService,
} from '@beverts312/backstage-plugin-nest-node';
import {
  FAKE_NEST,
  FakeNest,
  RunningFakeNest,
} from '@beverts312/backstage-plugin-nest-node/testUtils';
import { NestEntityProvider } from './NestEntityProvider';

const NAME = 'nest-thermostat-b543f3bea8c8';
const THERMOSTAT: NestThermostat = {
  type: 'thermostat',
  deviceId: FAKE_NEST.heatOnly,
  name: 'Upstairs',
  room: 'Bedroom',
  scale: 'celsius',
  modes: ['heat', 'off'],
  eco: true,
  limits: { minCelsius: 10, maxCelsius: 30 },
};

describe('NestEntityProvider', () => {
  const logger = mockServices.logger.mock();

  async function connect(nest: NestService) {
    let scheduled!: () => unknown;
    const provider = new NestEntityProvider({
      nest,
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

  describe('with the fake Nest', () => {
    let fake: FakeNest;
    let google: RunningFakeNest;
    let nest: ReturnType<typeof createNestService>;
    beforeEach(async () => {
      fake = new FakeNest({ eventDelayMs: 0, pullWaitMs: 50 });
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
            apiUrl: google.url,
          },
        }),
        logger,
      });
    });
    afterEach(async () => {
      nest.stop();
      await google.close();
    });

    const nextEvent = (type: NestEvent['type']) =>
      new Promise<void>(resolve => {
        const stop = nest.subscribe(event => {
          if (event.type === type) {
            stop();
            resolve();
          }
        });
      });

    it('provides a valid entity for each thermostat', async () => {
      const { applyMutation, entities } = await connect(nest);
      const [mutation] = applyMutation.mock.lastCall!;
      expect(mutation.type).toBe('full');
      expect(mutation.entities[0].locationKey).toBe('nest');
      expect(entities().map(({ metadata }) => metadata.title)).toEqual([
        'Living room',
        'Upstairs',
        'Garage',
      ]);
      const validate = entityEnvelopeSchemaValidator();
      for (const entity of entities()) {
        expect(() => validate(entity)).not.toThrow();
        expect(await resourceEntityV1alpha1Validator.check(entity)).toBe(true);
        expect(isNestThermostat(entity)).toBe(true);
      }
      expect(entities()[0].metadata.description).toBe('Nest thermostat');
      expect(entities()[1]).toEqual({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Resource',
        metadata: {
          name: NAME,
          title: 'Upstairs',
          description: 'Nest thermostat in Bedroom',
          annotations: {
            'backstage.io/managed-by-location': 'nest:google',
            'backstage.io/managed-by-origin-location': 'nest:google',
            'nest.beverts312.io/device-id': FAKE_NEST.heatOnly,
            'sensors.beverts312.io/id': `nest/${FAKE_NEST.heatOnly}`,
          },
        },
        spec: {
          type: 'nest-thermostat',
          owner: 'group:default/home',
          measures: ['temperature', 'humidity'],
        },
      });
    });

    it('writes nothing for what a thermostat reports', async () => {
      const { applyMutation, provider } = await connect(nest);
      applyMutation.mockClear();
      const reported = nextEvent('state');
      fake.changeThermostat(FAKE_NEST.heatOnly, {
        ambientTemperatureCelsius: 15,
      });
      await reported;
      await nest.setState(FAKE_NEST.heatOnly, { eco: true });
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(applyMutation).not.toHaveBeenCalled();
      provider.stop();
    });

    it('follows what is done in the app, and keeps the ref', async () => {
      const { applyMutation, entities, provider } = await connect(nest);
      applyMutation.mockClear();
      const written = new Promise<void>(resolve => {
        applyMutation.mockImplementationOnce(async () => resolve());
      });
      fake.rename(FAKE_NEST.heatOnly, 'Attic');
      await written;
      expect(entities()[1].metadata).toMatchObject({
        name: NAME,
        title: 'Attic',
      });
      const removed = new Promise<void>(resolve => {
        applyMutation.mockImplementationOnce(async () => resolve());
      });
      fake.removeDevice(FAKE_NEST.offline);
      await removed;
      expect(entities()).toHaveLength(2);
      provider.stop();
    });
  });

  describe('when the list changes', () => {
    const listDevices = jest.fn<Promise<NestThermostat[]>, []>();
    let emit: (event: NestEvent) => void;
    const unsubscribe = jest.fn();
    const start = async () => {
      listDevices.mockReset().mockResolvedValue([THERMOSTAT]);
      const context = await connect({
        listDevices,
        subscribe: (listener: typeof emit) => {
          emit = listener;
          return unsubscribe;
        },
      } as Partial<NestService> as NestService);
      context.applyMutation.mockClear();
      return context;
    };

    it('stops listening', async () => {
      const { applyMutation, provider } = await start();
      emit({ type: 'devices' });
      await new Promise(resolve => setTimeout(resolve, 5));
      expect(applyMutation).toHaveBeenCalledTimes(1);
      provider.stop();
      expect(unsubscribe).toHaveBeenCalled();
    });

    it.each([
      ['is unreachable', new ServiceUnavailableError('down')],
      ['had too many requests', new NestRateLimitError('wait')],
    ])('keeps the entities while Nest %s', async (_, error) => {
      const { applyMutation, run } = await start();
      listDevices.mockRejectedValueOnce(error);
      await run();
      expect(applyMutation).not.toHaveBeenCalled();
      await run();
      expect(applyMutation).toHaveBeenCalledTimes(1);
    });

    it('keeps the entities if there are suddenly no thermostats', async () => {
      const { applyMutation, run } = await start();
      listDevices.mockResolvedValueOnce([]);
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
