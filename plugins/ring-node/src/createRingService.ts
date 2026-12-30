import { LoggerService } from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { NotFoundError } from '@backstage/errors';
import { RingEvent } from '@beverts312/backstage-plugin-ring-common';
import { readRingConfig } from './config';
import { RingAccount } from './RingAccount';
import { RingClient } from './RingClient';
import { RingLinker } from './RingLinker';
import { RingService } from './types';

const KEEP_ALIVE_EVERY_MS = 3600_000;

/**
 * Uses the app in `ring`. Plugins should use `ringServiceRef`, which shares the link to
 * the account. Call `stop` when done.
 *
 * @public
 */
export function createRingService(options: {
  config: Config;
  logger: LoggerService;
}): RingService & { stop(): void } {
  const { logger } = options;
  const config = readRingConfig(options.config);
  const listeners = new Set<(event: RingEvent) => void>();
  const stopping = new AbortController();

  let timer: NodeJS.Timeout | undefined;
  const client = config && new RingClient(config, stopping.signal);
  const ring = client && {
    linker: new RingLinker(config, client),
    links: client.links,
    account: new RingAccount(client),
  };

  const keepAlive = () =>
    ring?.links.keepAlive().catch(error => {
      if (!stopping.signal.aborted) {
        logger.warn(`Could not keep the link to Ring fresh: ${error.message}`);
      }
    });

  const configured = () => {
    if (!ring) {
      throw new NotFoundError('Ring is not configured');
    }
    return ring;
  };

  const publish = (event: RingEvent) => {
    for (const listener of [...listeners]) {
      try {
        listener(event);
      } catch (error) {
        logger.error(`A listener for Ring events failed: ${error}`);
      }
    }
  };

  return {
    isConfigured: () => ring !== undefined,
    getLinkStatus: async () => (ring ? ring.links.getStatus() : 'off'),
    useLinkStore(store) {
      configured().links.useStore(store);
      clearInterval(timer);
      timer = setInterval(keepAlive, KEEP_ALIVE_EVERY_MS);
      timer.unref();
      keepAlive();
      // For plugins that started earlier, and couldn't ask for anything yet.
      publish({ type: 'link' });
    },
    receiveCode: async request => configured().linker.receiveCode(request),
    claimLink: async request => configured().linker.claimLink(request),
    unlink: async only => configured().linker.unlink(only),
    readWebhook: async (body, signature) =>
      configured().linker.readWebhook(body, signature),
    listDevices: async () => configured().account.listDevices(),
    listEvents: async (deviceId, page) =>
      configured().account.listEvents(deviceId, page),
    openRecording: async request => configured().account.openRecording(request),
    getSnapshot: async (deviceId, time) =>
      configured().account.getSnapshot(deviceId, time),
    startLive: async (deviceId, offer) =>
      configured().account.startLive(deviceId, offer),
    endLive: async sessionUrl => configured().account.endLive(sessionUrl),
    subscribe(listener) {
      // Wrapped, so subscribing the same function twice gives two of them.
      const entry = (event: RingEvent) => listener(event);
      listeners.add(entry);
      return () => {
        listeners.delete(entry);
      };
    },
    publish,
    stop() {
      clearInterval(timer);
      stopping.abort();
    },
  };
}
