/**
 * What can be set on a light, or on at least one light of a group. Every light
 * can be turned on and off.
 *
 * @public
 */
export interface LightCapabilities {
  brightness: boolean;
  color: boolean;
  /** The range of white light in kelvin, if it can be set. */
  temperature?: { min: number; max: number };
}

/**
 * The state of a light, or of a group of lights.
 *
 * @public
 */
export interface LightState {
  on: boolean;
  /** 1 to 100. Missing if it cannot be dimmed, or for a group that is off. */
  brightness?: number;
  /** `#rrggbb`. Missing when the light shows white by temperature. */
  color?: string;
  /** Kelvin. Missing when the light shows a color. */
  temperature?: number;
  /** False when it cannot be reached, e.g. it has no power. */
  reachable: boolean;
}

/**
 * A change to make. What is left out stays as it is, except that setting a
 * brightness, color or temperature also turns the light on.
 *
 * @public
 */
export interface LightStateChange {
  on?: boolean;
  /** 1 to 100. */
  brightness?: number;
  /** `#rrggbb`. How bright it is gets ignored; brightness is separate. */
  color?: string;
  /** Kelvin. A light uses the closest value it supports. */
  temperature?: number;
}

/**
 * A light, or a group of lights, and its state now. Both are missing if there
 * is nothing to control.
 *
 * @public
 */
export interface LightWithState {
  capabilities?: LightCapabilities;
  state?: LightState;
}
