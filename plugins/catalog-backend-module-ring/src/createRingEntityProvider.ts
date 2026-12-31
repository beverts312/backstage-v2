import {
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import { RingService } from '@beverts312/backstage-plugin-ring-node';
import {
  createDeviceEntityProvider,
  DeviceEntityProvider,
} from '@beverts312/backstage-plugin-smart-home-node';
import { toEntity } from './toEntity';

/**
 * Provides an entity for every doorbell and camera of the linked Ring account.
 *
 * @public
 */
export function createRingEntityProvider(options: {
  ring: RingService;
  logger: LoggerService;
  owner: string;
  taskRunner: SchedulerServiceTaskRunner;
}): DeviceEntityProvider {
  const { ring, logger, owner, taskRunner } = options;
  return createDeviceEntityProvider({
    // Must stay the same, or the entities from before stay in the catalog.
    name: 'ring',
    listEntities: async () =>
      (await ring.listDevices()).map(each => toEntity(each, owner)),
    subscribe: onChange =>
      ring.subscribe(({ type }) => {
        // Not the others: the entities don't say what happens.
        if (type === 'devices' || type === 'link') {
          onChange();
        }
      }),
    expectedErrors: ['RingLinkError', 'RingRateLimitError'],
    logger,
    taskRunner,
  });
}
