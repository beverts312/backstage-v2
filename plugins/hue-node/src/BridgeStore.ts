import {
  ClipConnectivity,
  ClipDevice,
  ClipEvent,
  ClipGroup,
  ClipLight,
  ClipRef,
  ClipResource,
  mergeClip,
} from './clip';
import { mirekToKelvin, xyToHex } from './color';
import { HueCapabilities, HueResource, HueState } from './types';

/** What can be controlled for a light, room or zone. */
export interface Controls {
  /** The services to send commands to. */
  services: ClipLight[];
  group: boolean;
  capabilities: HueCapabilities;
}

const NO_CAPABILITIES: HueCapabilities = { brightness: false, color: false };

function lightCapabilities(light: ClipLight): HueCapabilities {
  const schema = light.color_temperature?.mirek_schema;
  return {
    brightness: Boolean(light.dimming),
    color: Boolean(light.color),
    ...(light.color_temperature
      ? {
          // Mirek runs the other way. The defaults are what most lights have.
          temperature: {
            min: mirekToKelvin(schema?.mirek_maximum ?? 500),
            max: mirekToKelvin(schema?.mirek_minimum ?? 153),
          },
        }
      : {}),
  };
}

function combineCapabilities(
  a: HueCapabilities,
  b: HueCapabilities,
): HueCapabilities {
  const ranges = [a.temperature, b.temperature].flatMap(t => (t ? [t] : []));
  return {
    brightness: a.brightness || b.brightness,
    color: a.color || b.color,
    ...(ranges.length
      ? {
          temperature: {
            min: Math.min(...ranges.map(range => range.min)),
            max: Math.max(...ranges.map(range => range.max)),
          },
        }
      : {}),
  };
}

/**
 * To a bridge, a smart plug is a light. One that can be dimmed is used as a light, so
 * only the others are something else.
 */
const isPlug = (
  { product_data: product }: ClipDevice,
  capabilities: HueCapabilities,
) =>
  !capabilities.brightness &&
  (product.product_archetype === 'plug' || /plug/i.test(product.product_name));

/** A copy of what is on a bridge, in the bridge's terms, and views of it. */
export class BridgeStore {
  private resources = new Map<string, ClipResource>();

  constructor(private readonly bridge: string) {}

  load(resources: ClipResource[]) {
    this.resources = new Map(resources.map(r => [r.id, r]));
  }

  apply(events: ClipEvent[]) {
    for (const event of events) {
      for (const item of event.data ?? []) {
        const current = this.resources.get(item.id);
        if (event.type === 'delete') {
          this.resources.delete(item.id);
        } else if (event.type === 'add' && item.type) {
          this.resources.set(item.id, mergeClip(current ?? {}, item) as any);
        } else if (event.type === 'update' && current) {
          this.resources.set(item.id, mergeClip(current, item));
        }
      }
    }
  }

  listResources(): HueResource[] {
    const rooms = new Map(
      [...this.resources.values()]
        .filter(({ type }) => type === 'room')
        .flatMap(room => {
          const { children, metadata } = room as ClipGroup;
          return children.map(({ rid }) => [rid, metadata.name] as const);
        }),
    );
    return [...this.resources.values()].flatMap(resource => {
      switch (resource.type) {
        case 'device':
          return [this.toDevice(resource as ClipDevice, rooms)];
        case 'room':
        case 'zone':
          return [this.toGroup(resource as ClipGroup)];
        default:
          return [];
      }
    });
  }

  /** Undefined if there is no such device, room or zone. */
  getResource(id: string): HueResource | undefined {
    return this.listResources().find(({ resourceId }) => resourceId === id);
  }

  /** Undefined if it is not something with lights. */
  getControls(id: string): Controls | undefined {
    const resource = this.resources.get(id);
    if (resource?.type === 'device') {
      const services = this.services<ClipLight>(resource, 'light');
      return services.length
        ? {
            services,
            group: false,
            capabilities: services
              .map(lightCapabilities)
              .reduce(combineCapabilities),
          }
        : undefined;
    }
    if (resource?.type === 'room' || resource?.type === 'zone') {
      return {
        services: this.services<ClipLight>(resource, 'grouped_light'),
        group: true,
        capabilities: this.groupLights(resource as ClipGroup)
          .map(light => this.getControls(light)!.capabilities)
          .reduce(combineCapabilities, NO_CAPABILITIES),
      };
    }
    return undefined;
  }

  getState(id: string): HueState | undefined {
    const controls = this.getControls(id);
    if (!controls) {
      return undefined;
    }
    const { services, group } = controls;
    const on = services.some(service => service.on?.on);
    // A device can have several lights; show one that is on.
    const shown = services.find(service => service.on?.on) ?? services[0];
    const level = shown?.dimming?.brightness;
    const mirek = shown?.color_temperature?.mirek_valid
      ? shown.color_temperature.mirek
      : undefined;
    const xy = shown?.color?.xy;
    return {
      on,
      // The average of a group that is off is 0.
      ...(level ? { brightness: Math.max(1, Math.round(level)) } : {}),
      ...(!group && mirek ? { temperature: mirekToKelvin(mirek) } : {}),
      ...(!group && !mirek && xy ? { color: xyToHex(xy) } : {}),
      reachable: this.isReachable(id),
    };
  }

  /** The state of every light, room and zone, by resource ID. */
  listStates(): Map<string, HueState> {
    const states = new Map<string, HueState>();
    for (const { id, type } of this.resources.values()) {
      if (type === 'device' || type === 'room' || type === 'zone') {
        const state = this.getState(id);
        if (state) {
          states.set(id, state);
        }
      }
    }
    return states;
  }

  private toDevice(
    device: ClipDevice,
    rooms: Map<string, string>,
  ): HueResource {
    const capabilities = this.getControls(device.id)?.capabilities;
    const room = rooms.get(device.id);
    let type: HueResource['type'] = 'accessory';
    if (device.services.some(({ rtype }) => rtype === 'bridge')) {
      type = 'bridge';
    } else if (capabilities) {
      type = isPlug(device, capabilities) ? 'plug' : 'light';
    }
    return {
      bridge: this.bridge,
      resourceId: device.id,
      type,
      name: device.metadata.name,
      product: {
        name: device.product_data.product_name,
        modelId: device.product_data.model_id,
        manufacturer: device.product_data.manufacturer_name,
      },
      ...(capabilities ? { capabilities } : {}),
      ...(room ? { room } : {}),
    };
  }

  private toGroup(group: ClipGroup): HueResource {
    return {
      bridge: this.bridge,
      resourceId: group.id,
      type: group.type as 'room' | 'zone',
      name: group.metadata.name,
      capabilities: this.getControls(group.id)!.capabilities,
      lights: this.groupLights(group),
    };
  }

  /** Rooms hold devices, of any kind. Zones hold the lights of devices. */
  private groupLights(group: ClipGroup): string[] {
    const devices = group.children.flatMap(({ rid, rtype }) => {
      if (rtype === 'device') {
        return [rid];
      }
      const owner = this.resources.get(rid)?.owner;
      return rtype === 'light' && owner ? [owner.rid] : [];
    });
    return [...new Set(devices)].filter(id => {
      const device = this.resources.get(id);
      return device && this.services(device, 'light').length > 0;
    });
  }

  /** A room or zone is if any of its lights is, or if it has none. */
  isReachable(id: string): boolean {
    const resource = this.resources.get(id)!;
    if (resource.type !== 'device') {
      const lights = this.groupLights(resource as ClipGroup);
      return !lights.length || lights.some(light => this.isReachable(light));
    }
    return this.services<ClipConnectivity>(
      resource,
      'zigbee_connectivity',
    ).every(({ status }) => status === 'connected');
  }

  private services<T extends ClipResource>(
    resource: ClipResource,
    type: string,
  ): T[] {
    return ((resource.services ?? []) as ClipRef[]).flatMap(ref => {
      const service = this.resources.get(ref.rid);
      return ref.rtype === type && service ? [service as T] : [];
    });
  }
}
