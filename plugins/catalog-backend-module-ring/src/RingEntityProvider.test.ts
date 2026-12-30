import { mockServices } from '@backstage/backend-test-utils';
import {
  Entity,
  entityEnvelopeSchemaValidator,
  resourceEntityV1alpha1Validator,
} from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { ServiceUnavailableError } from '@backstage/errors';
import {
  isRingDevice,
  RingDevice,
  RingEvent,
} from '@beverts312/backstage-plugin-ring-common';
import {
  createRingService,
  RingLinkError,
  RingRateLimitError,
  RingService,
} from '@beverts312/backstage-plugin-ring-node';
import {
  FAKE_RING,
  FakeRing,
  MemoryLinkStore,
  RunningFakeRing,
} from '@beverts312/backstage-plugin-ring-node/testUtils';
import { RingEntityProvider } from './RingEntityProvider';

const TOKEN_KEY = 'k'.repeat(32);
const DEVICE: RingDevice = {
  type: 'camera',
  deviceId: 'a',
  name: 'Garden',
  online: true,
  hasBattery: false,
};

describe('RingEntityProvider', () => {
  const logger = mockServices.logger.mock();

  async function connect(ring: RingService) {
    let scheduled!: () => Promise<void>;
    const provider = new RingEntityProvider({
      ring,
      logger,
      owner: 'group:default/home',
      taskRunner: {
        run: async ({ fn }) => {
          scheduled = fn as () => Promise<void>;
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

  describe('with the fake Ring', () => {
    let fake: FakeRing;
    let api: RunningFakeRing;
    let ring: ReturnType<typeof createRingService>;
    beforeEach(async () => {
      fake = new FakeRing();
      api = await fake.listen();
      const { clientId, clientSecret, hmacKey } = FAKE_RING;
      ring = createRingService({
        config: new ConfigReader({
          ring: {
            clientId,
            clientSecret,
            hmacKey,
            tokenKey: TOKEN_KEY,
            apiUrl: api.url,
          },
        }),
        logger,
      });
    });
    afterEach(async () => {
      ring.stop();
      await api.close();
    });

    it('provides a valid entity for each doorbell and camera', async () => {
      ring.useLinkStore(fake.createLinkStore(TOKEN_KEY));
      const { applyMutation, entities, provider } = await connect(ring);
      const [mutation] = applyMutation.mock.lastCall!;
      expect(mutation.type).toBe('full');
      expect(mutation.entities[0].locationKey).toBe('ring');
      expect(
        entities().map(({ metadata, spec }) => [metadata.title, spec?.type]),
      ).toEqual([
        ['Front door', 'ring-doorbell'],
        ['Garden', 'ring-camera'],
        ['Driveway', 'ring-camera'],
        ['Shed', 'ring-camera'],
      ]);
      const validate = entityEnvelopeSchemaValidator();
      for (const entity of entities()) {
        expect(() => validate(entity)).not.toThrow();
        expect(await resourceEntityV1alpha1Validator.check(entity)).toBe(true);
        expect(isRingDevice(entity)).toBe(true);
      }
      // All of it, so nothing about its state.
      expect(entities()[0]).toEqual({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Resource',
        metadata: {
          name: expect.stringMatching(/^ring-doorbell-[0-9a-f]{12}$/),
          title: 'Front door',
          description: 'Ring doorbell',
          annotations: {
            'backstage.io/managed-by-location': 'ring:account',
            'backstage.io/managed-by-origin-location': 'ring:account',
            'ring.beverts312.io/device-id': FAKE_RING.doorbell,
            'sensors.beverts312.io/id': `ring/${FAKE_RING.doorbell}`,
          },
        },
        spec: {
          type: 'ring-doorbell',
          owner: 'group:default/home',
          measures: ['motion'],
        },
      });
      provider.stop();
    });

    it('provides them once an account is linked, and keeps them without', async () => {
      const { applyMutation, entities, provider } = await connect(ring);
      ring.useLinkStore(new MemoryLinkStore());
      await provider.sync();
      expect(applyMutation).not.toHaveBeenCalled();
      ring.useLinkStore(fake.createLinkStore(TOKEN_KEY));
      await provider.sync();
      expect(entities()).toHaveLength(4);

      applyMutation.mockClear();
      await ring.unlink();
      ring.publish({ type: 'link' });
      await provider.sync();
      expect(applyMutation).not.toHaveBeenCalled();
      provider.stop();
    });

    it('removes the entity of a device that was removed', async () => {
      ring.useLinkStore(fake.createLinkStore(TOKEN_KEY));
      const { entities, provider } = await connect(ring);
      await fake.removeDevice(FAKE_RING.wiredCamera);
      ring.publish({ type: 'devices' });
      await provider.sync();
      expect(entities().map(({ metadata }) => metadata.title)).toEqual([
        'Front door',
        'Garden',
        'Shed',
      ]);
      provider.stop();
    });
  });

  describe('when the list changes', () => {
    const listDevices = jest.fn<Promise<RingDevice[]>, []>();
    const unsubscribe = jest.fn();
    let emit: (event: RingEvent) => void;
    const start = async () => {
      listDevices.mockReset().mockResolvedValue([DEVICE]);
      const context = await connect({
        listDevices,
        subscribe: (listener: typeof emit) => {
          emit = listener;
          return unsubscribe;
        },
      } as Partial<RingService> as RingService);
      context.applyMutation.mockClear();
      listDevices.mockClear();
      return context;
    };
    const settle = () => new Promise(resolve => setTimeout(resolve, 5));

    it('asks once for many events, and not for what happens', async () => {
      const { applyMutation, provider } = await start();
      const at = new Date().toISOString();
      emit({ type: 'ding', deviceId: 'a', at });
      emit({ type: 'motion', deviceId: 'a', at, detection: 'person' });
      emit({ type: 'status', deviceId: 'a', online: false });
      await settle();
      expect(listDevices).not.toHaveBeenCalled();

      for (let i = 0; i < 5; i++) {
        emit({ type: 'devices' });
      }
      await settle();
      expect(applyMutation).toHaveBeenCalledTimes(1);
      provider.stop();
      expect(unsubscribe).toHaveBeenCalled();
    });

    it('asks again if something changed while it asked', async () => {
      await start();
      let answer!: (devices: RingDevice[]) => void;
      listDevices.mockReturnValueOnce(
        new Promise(resolve => {
          answer = resolve;
        }),
      );
      emit({ type: 'devices' });
      await settle();
      emit({ type: 'devices' });
      answer([DEVICE]);
      await settle();
      expect(listDevices).toHaveBeenCalledTimes(2);
    });

    it('changes the title of a renamed device, and never its ref', async () => {
      const { entities, run } = await start();
      await run();
      const [{ metadata: before }] = entities();
      listDevices.mockResolvedValueOnce([
        { ...DEVICE, name: 'Pond', online: false },
      ]);
      await run();
      expect(entities()[0].metadata).toEqual({ ...before, title: 'Pond' });
    });

    it.each([
      ['Ring is unreachable', new ServiceUnavailableError('down')],
      ['there were too many requests', new RingRateLimitError('wait')],
      ['the link has expired', new RingLinkError('expired')],
      ['no account is linked', new RingLinkError('not-linked')],
    ])('keeps the entities while %s', async (_, error) => {
      const { applyMutation, run } = await start();
      listDevices.mockRejectedValueOnce(error);
      await run();
      expect(applyMutation).not.toHaveBeenCalled();
      await run();
      expect(applyMutation).toHaveBeenCalledTimes(1);
    });

    it('keeps the entities if there are suddenly no devices', async () => {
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
