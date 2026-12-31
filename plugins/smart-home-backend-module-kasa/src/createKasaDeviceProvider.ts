import { isDeepStrictEqual } from 'util';
import { LoggerService } from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import {
  KASA_PROVIDER_ID,
  KasaDevice,
  KasaService,
  KasaStateChange,
  toKasaDevice,
} from '@beverts312/backstage-plugin-kasa-node';
import {
  DEVICE_CAPABILITIES,
  DeviceChange,
  DeviceState,
} from '@beverts312/backstage-plugin-smart-home-common';
import {
  DeviceError,
  DeviceProvider,
} from '@beverts312/backstage-plugin-smart-home-node';

function toDeviceState(device: KasaDevice): DeviceState {
  const { brightness, firmware, hardware, lastSeenAt, on, outlets } = device;
  const { protected: isProtected, reachable, signalDbm, type } = device;
  return {
    reachable,
    // Not known until it has answered.
    ...(on !== undefined &&
      (type === 'dimmer'
        ? { light: { on, ...(brightness !== undefined && { brightness }) } }
        : {
            switch: { on, protected: isProtected, ...(outlets && { outlets }) },
          })),
    diagnostics: {
      ...(lastSeenAt && { lastSeenAt }),
      ...(signalDbm !== undefined && { signalDbm }),
      ...(firmware && { firmware }),
      ...(hardware && { hardware }),
    },
  };
}

function toKasaChange(change: DeviceChange, type: string): KasaStateChange {
  if ('light' in change && type === 'dimmer') {
    const { brightness, color, on, temperature } = change.light;
    if (color !== undefined || temperature !== undefined) {
      throw new InputError('Kasa dimmers only have a brightness');
    }
    return { on, brightness };
  }
  if ('switch' in change && type !== 'dimmer') {
    return change.switch;
  }
  throw new InputError(
    `A Kasa ${type} has no ${Object.keys(change)[0]} to control`,
  );
}

/**
 * The Kasa devices of a service, which has their state at all times. It refuses to switch
 * what is protected, also if another entity of the same device doesn't say so.
 */
export function createKasaDeviceProvider(options: {
  /** Whether it is known yet which devices there are. */
  isReady: () => boolean;
  kasa: KasaService;
  logger: LoggerService;
}): DeviceProvider {
  const { isReady, kasa, logger } = options;
  const describe = () => kasa.listDevices().map(toKasaDevice);

  return {
    id: KASA_PROVIDER_ID,
    title: 'Kasa',

    getStatus: () => (isReady() ? 'ok' : 'unavailable'),

    async listDevices() {
      if (!isReady()) {
        throw new DeviceError('Kasa devices are still being looked for');
      }
      return describe();
    },

    async getStates(deviceIds) {
      return new Map(
        kasa
          .listDevices()
          .filter(({ deviceId }) => deviceIds.includes(deviceId))
          .map(device => [device.deviceId, toDeviceState(device)]),
      );
    },

    async setState(deviceId, change) {
      const device = kasa.listDevices().find(d => d.deviceId === deviceId);
      const name = device?.name ?? deviceId;
      // Before that, what it is comes from its entity, which may be wrong.
      if (!device?.lastSeenAt) {
        throw new DeviceError(`${name} hasn't answered yet`);
      }
      try {
        return toDeviceState(
          await kasa.setState(deviceId, toKasaChange(change, device.type)),
        );
      } catch (error) {
        const { message, name: errorName } = error as Error;
        if (errorName === 'ServiceUnavailableError') {
          // That has the address, which is not for every user to see.
          logger.warn(message);
          throw new DeviceError(`${name} can't be reached`);
        }
        throw errorName === 'KasaCommandError'
          ? new DeviceError(message)
          : error;
      }
    },

    subscribe(listener) {
      let known = describe();
      return kasa.subscribe(({ deviceIds }) => {
        const devices = describe();
        if (!isDeepStrictEqual(devices, known)) {
          known = devices;
          listener({ type: 'devices' });
        }
        const changed = devices.filter(each =>
          deviceIds.includes(each.deviceId),
        );
        if (changed.length) {
          listener({
            type: 'state',
            deviceIds: changed.map(({ deviceId }) => deviceId),
            capabilities: DEVICE_CAPABILITIES.filter(capability =>
              changed.some(each => each.capabilities[capability]),
            ),
          });
        }
      });
    },
  };
}
