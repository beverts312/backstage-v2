/** Everything that is read of what a device measures. @public */
export type ProtectMeasure =
  | 'temperature'
  | 'humidity'
  | 'light'
  | 'motion'
  | 'contact'
  | 'leak';

/** @public */
export interface ProtectDeviceRef {
  /** The console's name in config. */
  console: string;
  /** Protect's own ID, which stays the same when the device is renamed. */
  deviceId: string;
}

/**
 * What is known of how a device is. **What isn't known is left out**, such as a value that
 * is turned off, so never take a missing one for closed, dry or still. Times are ISO 8601.
 *
 * @public
 */
export interface ProtectDeviceState {
  /** Whether both the console and the device can be reached. If not, the rest is old. */
  connected: boolean;
  /** In °C. */
  temperature?: number;
  /** In percent of relative humidity. */
  humidity?: number;
  /** In lux. */
  light?: number;
  motion?: { detected: boolean; lastDetectedAt?: string };
  /** Whether the door, window or garage door is open. */
  contact?: { open: boolean; lastChangedAt?: string };
  leak?: { detected: boolean; lastDetectedAt?: string };
  batteryPercent?: number;
  batteryLow?: boolean;
  /** When someone last opened or moved the sensor. */
  tamperedAt?: string;
}

/** @public */
export interface ProtectDevice extends ProtectDeviceRef {
  /** A doorbell is a `camera`, as Protect doesn't tell them apart. */
  type: 'recorder' | 'sensor' | 'camera' | 'floodlight';
  /** Its name in Protect, or else its model. */
  name: string;
  model?: string;
  /** As `normalizeMacAddress` of `ubiquiti-common` writes it. */
  macAddress?: string;
  /** What it can measure, also if that is turned off or not known now. */
  measures: ProtectMeasure[];
  /** What a sensor is on: `door`, `window`, `garage`, `leak` or `none`. */
  mountType?: string;
  /** The device ID of the camera that a floodlight is paired with. */
  cameraId?: string;
  state: ProtectDeviceState;
  /**
   * When the state was last known to be right: now, or when it was last connected. Left out
   * if it wasn't since the start. ISO 8601.
   */
  observedAt?: string;
}

/** @public */
export interface ProtectConsoleStatus {
  name: string;
  /**
   * `connected` is with its events. While it isn't, no device is connected, and nothing is
   * said about the motion of cameras.
   */
  connection: 'connecting' | 'connected' | 'offline';
  /** Why it is offline. It can have the console's address. */
  error?: string;
  /** The version of Protect. */
  version?: string;
}

/** @public */
export type ProtectEvent =
  | { type: 'connection'; console: string; connected: boolean }
  /** Devices were added, removed or renamed, or can measure something else now. */
  | { type: 'devices'; console: string }
  /** The state of these devices is different. */
  | { type: 'state'; console: string; deviceIds: string[] };

/** @public */
export interface ProtectSnapshot {
  data: Buffer;
  contentType: string;
}

/**
 * The Protect consoles in config. It only reads from them, and **doesn't check
 * permissions**: plugins that use it have to.
 *
 * @public
 */
export interface ProtectService {
  listConsoles(): ProtectConsoleStatus[];
  /**
   * All recorders, sensors, cameras and floodlights, from memory. While the console is
   * offline, they are as they last were, with `connected: false`. Throws a
   * `ServiceUnavailableError` if it wasn't reached yet.
   */
  listDevices(console: string): Promise<ProtectDevice[]>;
  /**
   * Takes an image with a camera, from the console. `undefined` if the console can't get one
   * from this camera, as with some of other vendors.
   */
  getSnapshot(camera: ProtectDeviceRef): Promise<ProtectSnapshot | undefined>;
  /** Returns a function that stops it. */
  subscribe(listener: (event: ProtectEvent) => void): () => void;
}
