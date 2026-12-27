import {
  LightCapabilities,
  LightState,
  LightStateChange,
} from '@beverts312/backstage-plugin-lights-common';

/**
 * What a Hue resource is. A `light` is any device that can be switched,
 * including smart plugs. An `accessory` is any other device, such as a switch
 * or a sensor.
 *
 * @public
 */
export type HueResourceType =
  | 'bridge'
  | 'light'
  | 'accessory'
  | 'room'
  | 'zone';

/**
 * Identifies a resource: the name of its bridge in config, and its Hue ID.
 *
 * @public
 */
export interface HueTargetRef {
  bridge: string;
  resourceId: string;
}

/**
 * What can be set on a light, or on at least one light of a room or zone.
 * Every light can be turned on and off.
 *
 * @public
 */
export type HueCapabilities = LightCapabilities;

/**
 * A device, room or zone. This says what it is, not whether it is on.
 *
 * @public
 */
export interface HueResource extends HueTargetRef {
  type: HueResourceType;
  /** The name given in the Hue app. */
  name: string;
  /** Devices only. */
  product?: { name: string; modelId: string; manufacturer: string };
  /** Lights, rooms and zones only. */
  capabilities?: HueCapabilities;
  /** Rooms and zones only: the resource IDs of their lights. */
  lights?: string[];
}

/**
 * The state of a light, room or zone. A room or zone is on if any of its
 * lights is, has their average brightness, and has no color or temperature.
 *
 * @public
 */
export type HueState = LightState;

/**
 * A change to make. What is left out stays as it is, except that setting a
 * brightness, color or temperature also turns the light on.
 *
 * @public
 */
export type HueStateChange = LightStateChange;

/**
 * Something that changed on a bridge, whoever changed it:
 *
 * - `state`: the state of these lights, rooms and zones
 * - `resources`: something was added, removed, renamed or moved
 * - `connection`: the bridge was connected or lost
 *
 * @public
 */
export type HueEvent =
  | { type: 'state'; bridge: string; resourceIds: string[] }
  | { type: 'resources'; bridge: string }
  | { type: 'connection'; bridge: string; connected: boolean };
