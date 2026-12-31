import {
  LightCapabilities,
  LightState,
  LightStateChange,
} from '@beverts312/backstage-plugin-smart-home-common';

/**
 * What a Hue resource is. A `plug` is a smart plug that can't be dimmed, and an
 * `accessory` any device that can't be switched, such as a switch or a sensor.
 *
 * @public
 */
export type HueResourceType =
  | 'bridge'
  | 'light'
  | 'plug'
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
 * What can be set on a light or plug, or on at least one light of a room or zone.
 * Every one can be turned on and off.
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
  /** Lights, plugs, rooms and zones only. */
  capabilities?: HueCapabilities;
  /** Devices only: the name of the room it is in. */
  room?: string;
  /** Rooms and zones only: the resource IDs of their lights and plugs. */
  lights?: string[];
}

/**
 * The state of a light, plug, room or zone. A room or zone is on if any of its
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
 * - `state`: the state of these lights, plugs, rooms and zones
 * - `resources`: something was added, removed, renamed or moved
 * - `connection`: the bridge was connected or lost
 *
 * @public
 */
export type HueEvent =
  | { type: 'state'; bridge: string; resourceIds: string[] }
  | { type: 'resources'; bridge: string }
  | { type: 'connection'; bridge: string; connected: boolean };

/** A configured bridge, and whether it can be used now. @public */
export interface HueBridgeStatus {
  name: string;
  bridgeId: string;
  /** `connecting` is at startup, or just after the connection was lost. */
  connection: 'connecting' | 'connected' | 'offline';
  /** Why the bridge is offline. */
  error?: string;
}

/**
 * The configured Hue bridges. One connection to each is shared by every
 * plugin in the backend. State is kept up to date by the bridge's events, so
 * reading it is cheap.
 *
 * While a bridge is offline, methods that need it throw a
 * `ServiceUnavailableError`. A bridge or resource that does not exist is a
 * `NotFoundError`.
 *
 * @public
 */
export interface HueService {
  /** The configured bridges, or an empty list. */
  listBridges(): HueBridgeStatus[];

  /** Every device, room and zone of a bridge. */
  listResources(bridge: string): Promise<HueResource[]>;

  /** The state of a light, plug, room or zone. */
  getState(target: HueTargetRef): Promise<HueState>;

  /** Whether the bridge can reach a device, or any light of a room or zone. */
  isReachable(target: HueTargetRef): Promise<boolean>;

  /**
   * Changes a light, plug, room or zone, and gives its new state. Throws an
   * `InputError` if it cannot do what is asked, and a `HueCommandError` if
   * the bridge reports a problem.
   *
   * Changes are sent in order, as fast as the bridge allows. A change that is
   * still waiting is merged with a later one for the same target.
   */
  setState(target: HueTargetRef, change: HueStateChange): Promise<HueState>;

  /** Calls `listener` for every event. Returns a function to stop. */
  subscribe(listener: (event: HueEvent) => void): () => void;
}
