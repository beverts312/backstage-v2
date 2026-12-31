import {
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import { NestService } from '@beverts312/backstage-plugin-nest-node';
import {
  createDeviceEntityProvider,
  DeviceEntityProvider,
} from '@beverts312/backstage-plugin-smart-home-node';
import { toEntity } from './toEntity';

/**
 * Provides an entity for every thermostat of the Nest account.
 *
 * @public
 */
export function createNestEntityProvider(options: {
  nest: NestService;
  logger: LoggerService;
  owner: string;
  taskRunner: SchedulerServiceTaskRunner;
}): DeviceEntityProvider {
  const { nest, logger, owner, taskRunner } = options;
  return createDeviceEntityProvider({
    // Must stay the same, or the entities from before stay in the catalog.
    name: 'nest',
    listEntities: async () =>
      (await nest.listDevices()).map(each => toEntity(each, owner)),
    subscribe: onChange =>
      nest.subscribe(({ type }) => {
        // Not `state`: the entities don't say what a thermostat reports.
        if (type === 'devices') {
          onChange();
        }
      }),
    expectedErrors: ['NestRateLimitError'],
    logger,
    taskRunner,
  });
}
