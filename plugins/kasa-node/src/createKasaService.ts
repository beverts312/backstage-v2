import { LoggerService } from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { KasaEvent } from '@beverts312/backstage-plugin-kasa-common';
import { readKasaConfig } from './config';
import { KasaNetwork } from './KasaNetwork';
import { KasaService } from './types';

/**
 * Connects to the devices in `kasa.hosts`. Plugins should use
 * `kasaServiceRef`, which shares the connections. Call `stop` when done.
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
    config: readKasaConfig(options.config),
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
  network.start();

  return {
    listHosts: () => network.listHosts(),
    listDevices: () => network.listDevices(),
    getState: deviceId => network.getState(deviceId),
    setState: (deviceId, change) => network.setState(deviceId, change),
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
