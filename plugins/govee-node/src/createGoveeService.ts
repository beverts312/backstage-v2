import { LoggerService } from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { NotFoundError } from '@backstage/errors';
import { GoveeEvent } from '@beverts312/backstage-plugin-govee-common';
import { readGoveeConfig } from './config';
import { GoveeCloud } from './GoveeCloud';
import { GoveeService } from './types';

/**
 * Uses the Govee account in `govee`. Plugins should use `goveeServiceRef`,
 * which shares what is known. Call `stop` when done.
 *
 * @public
 */
export function createGoveeService(options: {
  config: Config;
  logger: LoggerService;
}): GoveeService & { stop(): void } {
  const { logger } = options;
  const listeners = new Set<(event: GoveeEvent) => void>();
  const config = readGoveeConfig(options.config);
  const cloud =
    config &&
    new GoveeCloud({
      config,
      logger,
      emit(event) {
        for (const listener of [...listeners]) {
          try {
            listener(event);
          } catch (error) {
            logger.error(`A listener for Govee events failed: ${error}`);
          }
        }
      },
    });

  const configured = () => {
    if (!cloud) {
      throw new NotFoundError('No Govee account is configured');
    }
    return cloud;
  };

  return {
    isConfigured: () => cloud !== undefined,
    listLights: async () => cloud?.listLights() ?? [],
    getState: async deviceId => configured().getState(deviceId),
    setState: async (deviceId, change) =>
      configured().setState(deviceId, change),
    subscribe(listener) {
      // Wrapped, so subscribing the same function twice gives two of them.
      const entry = (event: GoveeEvent) => listener(event);
      listeners.add(entry);
      return () => {
        listeners.delete(entry);
      };
    },
    stop: () => cloud?.stop(),
  };
}
