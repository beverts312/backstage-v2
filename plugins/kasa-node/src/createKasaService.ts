import { LoggerService } from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { KasaEvent } from '@beverts312/backstage-plugin-kasa-common';
import { readPollIntervalMs } from './config';
import { KasaNetwork } from './KasaNetwork';
import { KasaService } from './types';

/**
 * Connects to Kasa devices, once `setDevices` says which there are. Call `stop`
 * when done.
 *
 * @public
 */
export function createKasaService(options: {
  config: Config;
  logger: LoggerService;
}): KasaService & { stop(): void } {
  const { logger } = options;
  const listeners = new Set<(event: KasaEvent) => void>();
  const network = new KasaNetwork({
    pollIntervalMs: readPollIntervalMs(options.config),
    logger,
    emit(event) {
      for (const listener of [...listeners]) {
        try {
          listener(event);
        } catch (error) {
          logger.error(`A listener for Kasa events failed: ${error}`);
        }
      }
    },
  });

  return {
    setDevices: devices => network.setDevices(devices),
    listDevices: () => network.listDevices(),
    setState: (entityRef, change) => network.setState(entityRef, change),
    subscribe(listener) {
      // Wrapped, so subscribing the same function twice gives two of them.
      const entry = (event: KasaEvent) => listener(event);
      listeners.add(entry);
      return () => {
        listeners.delete(entry);
      };
    },
    stop: () => network.stop(),
  };
}
