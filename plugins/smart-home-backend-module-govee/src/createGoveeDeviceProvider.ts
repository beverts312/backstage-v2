import { InputError } from '@backstage/errors';
import {
  GOVEE_PROVIDER_ID,
  GoveeService,
  GoveeState,
  toGoveeDevice,
} from '@beverts312/backstage-plugin-govee-node';
import { DeviceState } from '@beverts312/backstage-plugin-smart-home-common';
import {
  DeviceError,
  DeviceProvider,
} from '@beverts312/backstage-plugin-smart-home-node';

const toDeviceState = ({ reachable, ...light }: GoveeState): DeviceState => ({
  reachable,
  light,
});

/** Lets users see why, if it is because of Govee and not of this backend. */
function toPublic(error: unknown): Error {
  const { message, name } = error as Error;
  switch (name) {
    case 'GoveeRateLimitError':
      return new DeviceError(message, { status: 429 });
    case 'GoveeCommandError':
      return new DeviceError(message, { status: 502 });
    default:
      return error as Error;
  }
}

/**
 * The lights of a Govee account. The service keeps what it knows for a while, so this
 * can ask it each time without more requests to Govee.
 */
export function createGoveeDeviceProvider(govee: GoveeService): DeviceProvider {
  let isAvailable = true;
  return {
    id: GOVEE_PROVIDER_ID,
    title: 'Govee',

    getStatus: () => (isAvailable ? 'ok' : 'unavailable'),

    async listDevices() {
      try {
        const lights = await govee.listLights();
        isAvailable = true;
        return lights.map(toGoveeDevice);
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
                return [
                  deviceId,
                  toDeviceState(await govee.getState(deviceId)),
                ];
              } catch (error) {
                return [deviceId, toPublic(error)];
              }
            },
          ),
        ),
      );
    },

    async setState(deviceId, change) {
      if (!('light' in change)) {
        throw new InputError('Govee only has lights');
      }
      try {
        return toDeviceState(await govee.setState(deviceId, change.light));
      } catch (error) {
        throw toPublic(error);
      }
    },

    subscribe: listener =>
      govee.subscribe(event =>
        listener(
          event.type === 'state'
            ? { ...event, capabilities: ['light'] }
            : { type: 'devices' },
        ),
      ),
  };
}
