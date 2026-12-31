import {
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import { GoveeService } from '@beverts312/backstage-plugin-govee-node';
import {
  createDeviceEntityProvider,
  DeviceEntityProvider,
} from '@beverts312/backstage-plugin-smart-home-node';
import { toEntity } from './toEntity';

/**
 * Provides an entity for every light of the Govee account.
 *
 * @public
 */
export function createGoveeEntityProvider(options: {
  govee: GoveeService;
  logger: LoggerService;
  owner: string;
  taskRunner: SchedulerServiceTaskRunner;
}): DeviceEntityProvider {
  const { govee, logger, owner, taskRunner } = options;
  return createDeviceEntityProvider({
    // Must stay the same, or the entities from before stay in the catalog.
    name: 'govee',
    listEntities: async () =>
      (await govee.listLights()).map(light => toEntity(light, owner)),
    subscribe: onChange =>
      govee.subscribe(({ type }) => {
        if (type === 'lights') {
          onChange();
        }
      }),
    expectedErrors: ['GoveeRateLimitError'],
    logger,
    taskRunner,
  });
}
