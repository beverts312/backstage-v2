import {
  HueResource,
  HueState,
  HueStateChange,
  HueTargetRef,
} from '@beverts312/backstage-plugin-hue-common';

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

  /** The state of a light, room or zone. */
  getState(target: HueTargetRef): Promise<HueState>;

  /**
   * Changes a light, room or zone, and gives its new state. Throws an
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
