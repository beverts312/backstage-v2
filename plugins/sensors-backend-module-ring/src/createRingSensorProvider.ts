import { LoggerService } from '@backstage/backend-plugin-api';
import {
  createRingReadings,
  RingService,
} from '@beverts312/backstage-plugin-ring-node';
import { SensorProvider } from '@beverts312/backstage-plugin-sensors-node';

/** Gives motion at Ring doorbells and cameras, by their device IDs. */
export function createRingSensorProvider(options: {
  logger: LoggerService;
  ring: RingService;
}): SensorProvider {
  const { getAll, subscribe } = createRingReadings(options);
  return {
    id: 'ring',
    // Only for connections, of which Ring also tells.
    pollInterval: { minutes: 5 },
    getStates: getAll,
    subscribe,
  };
}
