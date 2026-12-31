import {
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import { HueService } from '@beverts312/backstage-plugin-hue-node';
import {
  createDeviceEntityProvider,
  DeviceEntityProvider,
} from '@beverts312/backstage-plugin-smart-home-node';
import { toEntities } from './toEntities';

/** Adding a light or moving rooms around gives several events in a row. */
const SETTLE_MS = 2_000;

/**
 * Provides an entity for every device, room and zone on one bridge. There is
 * one of these for each bridge, so that one being offline does not matter to
 * the entities of the others.
 *
 * @public
 */
export function createHueEntityProvider(options: {
  bridge: string;
  hue: HueService;
  logger: LoggerService;
  owner: string;
  taskRunner: SchedulerServiceTaskRunner;
  /** How long to wait for more changes after one. */
  settleMs?: number;
}): DeviceEntityProvider {
  const { bridge, hue, logger, owner, settleMs, taskRunner } = options;
  return createDeviceEntityProvider({
    // Must stay the same, or the entities from before stay in the catalog.
    name: `hue:${bridge}`,
    listEntities: async () =>
      toEntities(await hue.listResources(bridge), owner),
    subscribe: onChange =>
      hue.subscribe(event => {
        // Not `state`: the entities don't say whether a light is on.
        if (event.type === 'resources' && event.bridge === bridge) {
          onChange();
        }
      }),
    // A bridge always lists itself. If not, the list can't be complete, and using it
    // would remove entities.
    isComplete: entities =>
      entities.some(({ spec }) => spec?.type === 'bridge'),
    settleMs: settleMs ?? SETTLE_MS,
    logger,
    taskRunner,
  });
}
