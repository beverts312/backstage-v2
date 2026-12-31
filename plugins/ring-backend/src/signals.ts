import { LoggerService } from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { SignalsService } from '@backstage/plugin-signals-node';
import {
  RING_SIGNALS_CHANNEL,
  RingSignal,
} from '@beverts312/backstage-plugin-ring-common';
import { RingService } from '@beverts312/backstage-plugin-ring-node';

const CAMERA_READERS = ['smartHome.admins', 'smartHome.access.camera.readers'];
const ADMINS = ['ring.admins'];

/** The settings with who is told, which the permission policy uses too. */
function keysOf(type: RingSignal['type']): string[] {
  switch (type) {
    case 'export':
      return ADMINS;
    case 'link':
      return [...ADMINS, ...CAMERA_READERS];
    default:
      return CAMERA_READERS;
  }
}

/**
 * Tells open pages that something happened, so they can ask for it. Only those of who may see
 * the events of cameras, and never everyone: this alone shows when someone is home. The
 * account and exports are for those who manage them.
 */
export function createRingSignals(options: {
  config: Config;
  logger: LoggerService;
  ring: RingService;
  signals: SignalsService;
}): { publish: (signal: RingSignal) => void; stop: () => void } {
  const { config, logger, ring, signals } = options;
  const publish = (message: RingSignal) => {
    const audience = new Set(
      keysOf(message.type)
        .flatMap(key => config.getOptionalStringArray(key) ?? [])
        // Signals compares them exactly, and what users own is in lower case.
        .map(ref => ref.toLocaleLowerCase('en-US')),
    );
    if (!audience.size) {
      return;
    }
    signals
      .publish({
        recipients: { type: 'user', entityRef: [...audience] },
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
