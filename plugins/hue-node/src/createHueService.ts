import { LoggerService } from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { NotFoundError } from '@backstage/errors';
import { readHueConfig } from './config';
import { HueBridge } from './HueBridge';
import { HueEvent, HueService, HueTargetRef } from './types';

/**
 * Connects to the bridges in `hue.bridges`. Plugins should use
 * `hueServiceRef`, which shares the connections. Call `stop` when done.
 *
 * @public
 */
export function createHueService(options: {
  config: Config;
  logger: LoggerService;
}): HueService & { stop(): void } {
  const listeners = new Set<(event: HueEvent) => void>();
  const { logger } = options;

  const emit = (event: HueEvent) => {
    for (const listener of [...listeners]) {
      try {
        listener(event);
      } catch (error) {
        logger.error(`A listener for Hue events failed: ${error}`);
      }
    }
  };

  const bridges = new Map(
    readHueConfig(options.config).map(config => [
      config.name,
      new HueBridge({ config, logger, emit }),
    ]),
  );
  bridges.forEach(bridge => bridge.start());

  const find = (name: string) => {
    const bridge = bridges.get(name);
    if (!bridge) {
      throw new NotFoundError(`No Hue bridge named '${name}' is configured`);
    }
    return bridge;
  };

  return {
    listBridges: () => [...bridges.values()].map(bridge => bridge.status()),
    listResources: async name => find(name).listResources(),
    getState: async (target: HueTargetRef) =>
      find(target.bridge).getState(target.resourceId),
    isReachable: async target =>
      find(target.bridge).isReachable(target.resourceId),
    setState: async (target, change) =>
      find(target.bridge).setState(target.resourceId, change),
    subscribe(listener) {
      // Wrapped, so subscribing the same function twice gives two of them.
      const entry = (event: HueEvent) => listener(event);
      listeners.add(entry);
      return () => {
        listeners.delete(entry);
      };
    },
    stop: () => bridges.forEach(bridge => bridge.stop()),
  };
}
