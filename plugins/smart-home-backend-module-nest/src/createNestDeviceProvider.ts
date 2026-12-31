import { LoggerService } from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import {
  NEST_PROVIDER_ID,
  NestKnownState,
  NestService,
  NestState,
  toNestDevice,
} from '@beverts312/backstage-plugin-nest-node';
import { DeviceState } from '@beverts312/backstage-plugin-smart-home-common';
import {
  DeviceError,
  DeviceProvider,
  DeviceReadings,
} from '@beverts312/backstage-plugin-smart-home-node';

const toDeviceState = ({
  reachable,
  ...thermostat
}: NestState): DeviceState => ({ reachable, thermostat });

function toReadings({ state, observedAt }: NestKnownState): DeviceReadings {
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

/** Lets users see why, if it is because of Nest and not of this backend. */
function toPublic(error: unknown): Error {
  const { message, name } = error as Error;
  switch (name) {
    case 'NestRateLimitError':
      return new DeviceError(message, { status: 429 });
    case 'NestCommandError':
      return new DeviceError(message);
    default:
      return error as Error;
  }
}

/**
 * The thermostats of a Google account. The service keeps what it knows for a while, so
 * this can ask it each time without more requests to Google.
 */
export function createNestDeviceProvider(options: {
  logger: LoggerService;
  nest: NestService;
}): DeviceProvider {
  const { logger, nest } = options;
  let isAvailable = true;

  // Only what is known already, so that polling costs no requests.
  const getKnownReadings = async () =>
    new Map(
      (await nest.getKnownStates()).map(known => [
        known.deviceId,
        toReadings(known),
      ]),
    );

  return {
    id: NEST_PROVIDER_ID,
    title: 'Nest',

    getStatus: () => (isAvailable ? 'ok' : 'unavailable'),

    async listDevices() {
      try {
        const thermostats = await nest.listDevices();
        isAvailable = true;
        return thermostats.map(toNestDevice);
      } catch (error) {
        isAvailable = false;
        throw toPublic(error);
      }
    },

    async getStates(deviceIds) {
      return new Map(
        await Promise.all(
          deviceIds.map(
            async (deviceId): Promise<[string, DeviceState | Error]> => {
              try {
                return [deviceId, toDeviceState(await nest.getState(deviceId))];
              } catch (error) {
                return [deviceId, toPublic(error)];
              }
            },
          ),
        ),
      );
    },

    async setState(deviceId, change) {
      if (!('thermostat' in change)) {
        throw new InputError('Nest only has thermostats');
      }
      try {
        return toDeviceState(await nest.setState(deviceId, change.thermostat));
      } catch (error) {
        throw toPublic(error);
      }
    },

    readings: { pollInterval: { minutes: 1 }, getKnownReadings },

    subscribe: listener =>
      nest.subscribe(event => {
        if (event.type === 'devices') {
          listener({ type: 'devices' });
          return;
        }
        const { deviceIds } = event;
        listener({ type: 'state', deviceIds, capabilities: ['thermostat'] });
        getKnownReadings()
          .then(all =>
            listener({
              type: 'readings',
              readings: new Map(
                [...all].filter(([id]) => deviceIds.includes(id)),
              ),
            }),
          )
          // The next poll gets it.
          .catch(error =>
            logger.debug('Could not push what Nest thermostats measure', error),
          );
      }),
  };
}
