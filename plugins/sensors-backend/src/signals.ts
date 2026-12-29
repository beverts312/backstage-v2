import { LoggerService } from '@backstage/backend-plugin-api';
import { SignalsService } from '@backstage/plugin-signals-node';
import {
  SENSORS_SIGNALS_CHANNEL,
  SensorId,
  SensorsEvent,
} from '@beverts312/backstage-plugin-sensors-common';

/**
 * Tells open pages which sensors changed, so they can ask for the readings.
 * Only those of the audience, and never everyone: that a motion sensor changed
 * says as much as its reading.
 */
export function createSignalSender(options: {
  audience: string[];
  logger: LoggerService;
  signals: SignalsService;
}): (sensors: SensorId[]) => void {
  const { audience, logger, signals } = options;
  if (!audience.length) {
    return () => {};
  }
  return sensors => {
    const message: SensorsEvent = {
      type: 'state',
      // Not checked, as a wrong ID from a provider must not stop the rest.
      sensorIds: sensors.map(({ provider, id }) => `${provider}/${id}`),
    };
    signals
      .publish({
        recipients: { type: 'user', entityRef: audience },
        channel: SENSORS_SIGNALS_CHANNEL,
        message: { ...message },
      })
      .catch(error => logger.warn('Could not publish a sensor signal', error));
  };
}
