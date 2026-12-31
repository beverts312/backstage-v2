import { InputError, NotFoundError } from '@backstage/errors';
import {
  HUE_PROVIDER_ID,
  HueResource,
  HueService,
  HueState,
  HueStateChange,
  parseHueDeviceId,
  toHueDevice,
} from '@beverts312/backstage-plugin-hue-node';
import {
  DeviceChange,
  DeviceState,
} from '@beverts312/backstage-plugin-smart-home-common';
import {
  DeviceError,
  DeviceProvider,
} from '@beverts312/backstage-plugin-smart-home-node';

/** Lets users see why, without the address of the bridge, which is in the log. */
function toPublic(error: unknown, bridge: string): Error {
  const { message, name } = error as Error;
  switch (name) {
    case 'ServiceUnavailableError':
      return new DeviceError(`Hue bridge '${bridge}' is offline`);
    case 'HueCommandError':
      return new DeviceError(message);
    default:
      return error as Error;
  }
}

const isPlug = (resource: HueResource) =>
  toHueDevice(resource).capabilities.switch !== undefined;

function toDeviceState(resource: HueResource, state: HueState): DeviceState {
  const { reachable, ...light } = state;
  return isPlug(resource)
    ? { reachable, switch: { on: light.on, protected: false } }
    : { reachable, light };
}

function toHueChange(
  resource: HueResource,
  change: DeviceChange,
): HueStateChange {
  if ('light' in change && !isPlug(resource)) {
    return change.light;
  }
  if ('switch' in change && isPlug(resource)) {
    const { on, outlet } = change.switch;
    if (outlet !== undefined) {
      throw new InputError(`Hue ${resource.name} only has one outlet`);
    }
    return { on };
  }
  throw new InputError(
    `Hue ${resource.name} has no ${Object.keys(change)[0]} to control`,
  );
}

/**
 * The devices, rooms and zones of all bridges. The service follows each bridge, so
 * asking it costs the bridge nothing.
 */
export function createHueDeviceProvider(hue: HueService): DeviceProvider {
  // What was last on each bridge, so that its devices say why while it is offline.
  const known = new Map<string, HueResource[]>();

  async function list(bridge: string): Promise<HueResource[]> {
    try {
      const resources = await hue.listResources(bridge);
      known.set(bridge, resources);
      return resources;
    } catch (error) {
      throw toPublic(error, bridge);
    }
  }

  const find = (resources: HueResource[], deviceId: string) => {
    const { resourceId } = parseHueDeviceId(deviceId);
    const resource = resources.find(each => each.resourceId === resourceId);
    if (!resource) {
      throw new NotFoundError(`Hue has no device '${deviceId}'`);
    }
    return resource;
  };

  async function readState(resource: HueResource): Promise<DeviceState> {
    const { capabilities } = toHueDevice(resource);
    return capabilities.light || capabilities.switch
      ? toDeviceState(resource, await hue.getState(resource))
      : { reachable: await hue.isReachable(resource) };
  }

  return {
    id: HUE_PROVIDER_ID,
    title: 'Philips Hue',

    getStatus() {
      const bridges = hue.listBridges();
      const offline = bridges.filter(each => each.connection === 'offline');
      if (!offline.length) {
        return 'ok';
      }
      return offline.length < bridges.length ? 'partial' : 'unavailable';
    },

    async listDevices() {
      const lists = await Promise.all(
        hue
          .listBridges()
          .map(({ name }) =>
            list(name).catch((error: Error) => known.get(name) ?? error),
          ),
      );
      const errors = lists.filter(each => each instanceof Error);
      if (errors.length && errors.length === lists.length) {
        throw errors[0];
      }
      return lists.flatMap(each =>
        each instanceof Error ? [] : each.map(toHueDevice),
      );
    },

    async getStates(deviceIds) {
      const lists = new Map<string, Promise<HueResource[]>>();
      return new Map(
        await Promise.all(
          deviceIds.map(
            async (deviceId): Promise<[string, DeviceState | Error]> => {
              try {
                const { bridge } = parseHueDeviceId(deviceId);
                const resources = lists.get(bridge) ?? list(bridge);
                lists.set(bridge, resources);
                const resource = find(await resources, deviceId);
                return [deviceId, await readState(resource)];
              } catch (error) {
                return [deviceId, toPublic(error, deviceId.split('/')[0])];
              }
            },
          ),
        ),
      );
    },

    async setState(deviceId, change) {
      const { bridge } = parseHueDeviceId(deviceId);
      const resource = find(await list(bridge), deviceId);
      const next = toHueChange(resource, change);
      try {
        return toDeviceState(resource, await hue.setState(resource, next));
      } catch (error) {
        throw toPublic(error, bridge);
      }
    },

    subscribe: listener =>
      hue.subscribe(event =>
        listener(
          event.type === 'state'
            ? {
                type: 'state',
                deviceIds: event.resourceIds.map(id => `${event.bridge}/${id}`),
                capabilities: ['light', 'switch'],
              }
            : { type: 'devices' },
        ),
      ),
  };
}
