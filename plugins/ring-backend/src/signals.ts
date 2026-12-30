import { LoggerService } from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { SignalsService } from '@backstage/plugin-signals-node';
import {
  RING_SIGNALS_CHANNEL,
  RingSignal,
} from '@beverts312/backstage-plugin-ring-common';
import { RingService } from '@beverts312/backstage-plugin-ring-node';

/**
 * Tells open pages that something happened, so they can ask for it. Only those of readers
 * and admins, and never everyone: this alone shows when someone is home.
 */
export function createRingSignals(options: {
  config: Config;
  logger: LoggerService;
  ring: RingService;
  signals: SignalsService;
}): { publish: (signal: RingSignal) => void; stop: () => void } {
  const { config, logger, ring, signals } = options;
  const refs = ['ring.admins', 'ring.readers'].flatMap(
    key => config.getOptionalStringArray(key) ?? [],
  );
  // Signals compares them exactly, and what users own is in lower case.
  const audience = [
    ...new Set(refs.map(ref => ref.toLocaleLowerCase('en-US'))),
  ];
  if (!audience.length) {
    return { publish: () => {}, stop: () => {} };
  }
  const publish = (message: RingSignal) => {
    signals
      .publish({
        recipients: { type: 'user', entityRef: audience },
        channel: RING_SIGNALS_CHANNEL,
        message: { ...message },
      })
      .catch(error => logger.warn('Could not publish a Ring signal', error));
  };
  const stop = ring.subscribe(event =>
    publish({
      type: event.type,
      ...('deviceId' in event && { deviceId: event.deviceId }),
    }),
  );
  return { publish, stop };
}
