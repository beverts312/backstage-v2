import { LoggerService } from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { SignalsService } from '@backstage/plugin-signals-node';
import {
  DeviceCapability,
  DeviceId,
  SMART_HOME_SIGNALS_CHANNEL,
  SmartHomeEvent,
} from '@beverts312/backstage-plugin-smart-home-common';

/** That something changed says as much as the state itself, so not for everyone. */
const PRIVATE_READERS = {
  sensor: 'smartHome.access.sensor.readers',
  camera: 'smartHome.access.camera.readers',
};

const isPrivate = (
  capability: DeviceCapability,
): capability is keyof typeof PRIVATE_READERS => capability in PRIVATE_READERS;

export interface SmartHomeSignals {
  /** The list of devices is different. */
  sendDevices(): void;
  sendState(devices: DeviceId[], capabilities: DeviceCapability[]): void;
}

/**
 * Tells open pages what changed, so they can ask for it. Everyone who is signed in gets
 * what everyone may see. What sensors and cameras do only goes to their readers and
 * admins, by the settings that the permission policy uses too.
 */
export function createSmartHomeSignals(options: {
  config: Config;
  logger: LoggerService;
  signals: SignalsService;
}): SmartHomeSignals {
  const { config, logger, signals } = options;
  const audienceOf = (key: string) => [
    ...new Set(
      ['smartHome.admins', key]
        .flatMap(each => config.getOptionalStringArray(each) ?? [])
        // Signals compares them exactly, and what users own is in lower case.
        .map(ref => ref.toLocaleLowerCase('en-US')),
    ),
  ];
  const audiences = {
    sensor: audienceOf(PRIVATE_READERS.sensor),
    camera: audienceOf(PRIVATE_READERS.camera),
  };

  const send = (message: SmartHomeEvent, audience?: string[]) => {
    if (audience && !audience.length) {
      return;
    }
    signals
      .publish({
        recipients: audience
          ? { type: 'user', entityRef: audience }
          : { type: 'broadcast' },
        channel: SMART_HOME_SIGNALS_CHANNEL,
        message: JSON.parse(JSON.stringify(message)),
      })
      .catch(error =>
        logger.warn('Could not publish a smart home signal', error),
      );
  };

  return {
    sendDevices: () => send({ type: 'devices' }),
    sendState(devices, capabilities) {
      if (!devices.length) {
        return;
      }
      const forAll = capabilities.filter(each => !isPrivate(each));
      if (forAll.length) {
        send({ type: 'state', capabilities: forAll, devices });
      }
      // One each, as who may see sensors may not see cameras.
      capabilities.filter(isPrivate).forEach(each => {
        send({ type: 'state', capabilities: [each], devices }, audiences[each]);
      });
    },
  };
}
