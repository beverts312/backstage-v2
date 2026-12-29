import { LoggerService } from '@backstage/backend-plugin-api';
import {
  NestKnownState,
  NestService,
} from '@beverts312/backstage-plugin-nest-node';
import { SensorState } from '@beverts312/backstage-plugin-sensors-common';
import { SensorProvider } from '@beverts312/backstage-plugin-sensors-node';

function toSensorState({ state, observedAt }: NestKnownState): SensorState {
  const { reachable, temperatureCelsius, humidityPercent } = state;
  // A reading without a time can be from any time, so is no use.
  const reading = (value?: number) =>
    value === undefined || !observedAt ? undefined : { value, observedAt };
  const temperature = reading(temperatureCelsius);
  const humidity = reading(humidityPercent);
  return {
    reachable,
    readings: {
      ...(temperature && { temperature }),
      ...(humidity && { humidity }),
    },
  };
}

/**
 * Gives what the Nest plugins know of thermostats, by their device IDs. As it
 * only uses what is known already, it can be asked often: that costs no request
 * to Google, and confirms readings that stay the same.
 */
export function createNestSensorProvider(options: {
  logger: LoggerService;
  nest: NestService;
}): SensorProvider {
  const { logger, nest } = options;
  const getStates = async () =>
    new Map(
      (await nest.getKnownStates()).map(known => [
        known.deviceId,
        toSensorState(known),
      ]),
    );
  return {
    id: 'nest',
    pollInterval: { minutes: 1 },
    getStates,
    subscribe: onChange =>
      nest.subscribe(event => {
        getStates()
          .then(states =>
            onChange(
              event.type === 'state'
                ? new Map(
                    [...states].filter(([id]) => event.deviceIds.includes(id)),
                  )
                : states,
            ),
          )
          // The next poll gets it.
          .catch(error =>
            logger.debug('Could not push what Nest thermostats measure', error),
          );
      }),
  };
}
