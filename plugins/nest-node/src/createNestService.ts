import { LoggerService } from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { NotFoundError } from '@backstage/errors';
import { NestEvent } from '@beverts312/backstage-plugin-nest-common';
import { readNestConfig } from './config';
import { NestHome } from './NestHome';
import { NestService } from './types';

/**
 * Uses the Google account in `nest`. Plugins should use `nestServiceRef`,
 * which shares what is known. Call `stop` when done.
 *
 * @public
 */
export function createNestService(options: {
  config: Config;
  logger: LoggerService;
}): NestService & { stop(): void } {
  const { logger } = options;
  const listeners = new Set<(event: NestEvent) => void>();
  const config = readNestConfig(options.config);
  if (!config && options.config.has('nest.events')) {
    logger.warn(
      'Nest is off: nest.events is set, but projectId, clientId, clientSecret and refreshToken are not. If they come from environment variables, check that the backend gets those',
    );
  }
  const home =
    config &&
    new NestHome({
      config,
      logger,
      emit(event) {
        for (const listener of [...listeners]) {
          try {
            listener(event);
          } catch (error) {
            logger.error(`A listener for Nest events failed: ${error}`);
          }
        }
      },
    });
  home?.start();

  const configured = () => {
    if (!home) {
      throw new NotFoundError('No Nest account is configured');
    }
    return home;
  };

  return {
    isConfigured: () => home !== undefined,
    listDevices: async () => home?.listDevices() ?? [],
    getState: async deviceId => configured().getState(deviceId),
    getKnownStates: async () => home?.getKnownStates() ?? [],
    setState: async (deviceId, change) =>
      configured().setState(deviceId, change),
    subscribe(listener) {
      // Wrapped, so subscribing the same function twice gives two of them.
      const entry = (event: NestEvent) => listener(event);
      listeners.add(entry);
      return () => {
        listeners.delete(entry);
      };
    },
    stop: () => home?.stop(),
  };
}
