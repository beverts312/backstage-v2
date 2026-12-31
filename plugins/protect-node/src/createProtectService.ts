import { LoggerService } from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { NotFoundError } from '@backstage/errors';
import { readProtectConfig } from './config';
import { ProtectConsole } from './ProtectConsole';
import { ProtectEvent, ProtectService } from './types';

/**
 * Connects to the consoles in `protect.consoles`. Plugins should use
 * `protectServiceRef`, which shares the connections. Call `stop` when done.
 *
 * @public
 */
export function createProtectService(options: {
  config: Config;
  logger: LoggerService;
  /** The first wait before connecting again. Defaults to 1 second. */
  retryMs?: number;
}): ProtectService & { stop(): void } {
  const { logger, retryMs } = options;
  const listeners = new Set<(event: ProtectEvent) => void>();

  const emit = (event: ProtectEvent) => {
    for (const listener of [...listeners]) {
      try {
        listener(event);
      } catch (error) {
        logger.error(`A listener for Protect events failed: ${error}`);
      }
    }
  };

  const consoles = new Map(
    readProtectConfig(options.config).map(config => [
      config.name,
      new ProtectConsole({ config, logger, emit, retryMs }),
    ]),
  );
  consoles.forEach(protect => protect.start());

  const find = (name: string) => {
    const protect = consoles.get(name);
    if (!protect) {
      throw new NotFoundError(
        `No console named '${name}' is configured for Protect`,
      );
    }
    return protect;
  };

  return {
    listConsoles: () => [...consoles.values()].map(item => item.status()),
    listDevices: async name => find(name).listDevices(),
    getSnapshot: async camera =>
      find(camera.console).getSnapshot(camera.deviceId),
    subscribe(listener) {
      // Wrapped, so subscribing the same function twice gives two of them.
      const entry = (event: ProtectEvent) => listener(event);
      listeners.add(entry);
      return () => {
        listeners.delete(entry);
      };
    },
    stop: () => consoles.forEach(protect => protect.stop()),
  };
}
