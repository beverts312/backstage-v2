import {
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import { ProtectService } from '@beverts312/backstage-plugin-protect-node';
import {
  createDeviceEntityProvider,
  DeviceEntityProvider,
} from '@beverts312/backstage-plugin-smart-home-node';
import { toEntities } from './toEntities';

/** Adopting a device gives several events in a row. */
const SETTLE_MS = 2_000;

/**
 * Provides an entity for every device on one console. There is one of these for each
 * console, so that one being offline does not matter to the entities of the others.
 *
 * @public
 */
export function createProtectEntityProvider(options: {
  /** Its name in config. */
  console: string;
  protect: ProtectService;
  logger: LoggerService;
  owner: string;
  taskRunner: SchedulerServiceTaskRunner;
  /** How long to wait for more changes after one. */
  settleMs?: number;
}): DeviceEntityProvider {
  const { logger, owner, protect, settleMs, taskRunner } = options;
  const ignored = new Set<string>();
  return createDeviceEntityProvider({
    // Must stay the same, or the entities from before stay in the catalog.
    name: `protect:${options.console}`,
    listEntities: async () => {
      const devices = await protect.listDevices(options.console);
      const isUsed = (device: (typeof devices)[number]) =>
        device.type !== 'sensor' || device.measures.length > 0;
      for (const device of devices) {
        if (!isUsed(device) && !ignored.has(device.deviceId)) {
          ignored.add(device.deviceId);
          logger.info(
            `Left out the Protect sensor '${device.name}': it measures nothing that is supported`,
          );
        }
      }
      return toEntities(devices.filter(isUsed), owner);
    },
    subscribe: onChange =>
      protect.subscribe(event => {
        // Not `state`: the entities don't say what a sensor measures.
        if (event.type === 'devices' && event.console === options.console) {
          onChange();
        }
      }),
    // A console always lists its recorder. If not, the list can't be complete, and using
    // it would remove entities.
    isComplete: entities =>
      entities.some(({ spec }) => spec?.type === 'recorder'),
    settleMs: settleMs ?? SETTLE_MS,
    logger,
    taskRunner,
  });
}
