import { LoggerService } from '@backstage/backend-plugin-api';
import { ServiceUnavailableError } from '@backstage/errors';
import {
  DEVICE_CAPABILITIES,
  DeviceChange,
  DeviceDescription,
  DeviceProviderInfo,
  DeviceState,
  isDeviceProviderId,
} from '@beverts312/backstage-plugin-smart-home-common';
import {
  DeviceLiveSession,
  DeviceProvider,
  DeviceProviderEvent,
  DeviceReadings,
  DeviceSnapshot,
} from '@beverts312/backstage-plugin-smart-home-node';
import { pollIntervalOf, ReadingsPoller } from './ReadingsPoller';
import { SmartHomeSignals } from './signals';
import { withTimeout } from './withTimeout';

/** How long a provider may take before others don't wait for it any more. */
export interface ProviderTimeouts {
  readMs: number;
  /** Longer, as vendors make changes wait for the one before. */
  changeMs: number;
}

const DEFAULT_TIMEOUTS: ProviderTimeouts = { readMs: 10_000, changeMs: 30_000 };

/** How long an image is given to others who ask for the same camera. */
const SHARE_SNAPSHOT_MS = 5_000;
const MAX_SNAPSHOT_BYTES = 20 * 1024 * 1024;

/** The contract says that users see the messages of these. */
const PUBLIC_ERRORS = [
  'ConflictError',
  'DeviceError',
  'InputError',
  'NotAllowedError',
  'NotFoundError',
];

export interface ConnectionOptions {
  logger: LoggerService;
  signals: SmartHomeSignals;
  /** How old a reading may be. */
  staleAfterMs: number;
  timeouts?: ProviderTimeouts;
}

/**
 * One provider, and all that it may do wrong: it doesn't make others wait forever, and
 * the reason of an error that isn't for users goes to the log.
 */
export class ProviderConnection {
  readonly id: string;
  readonly title: string;
  private readonly timeouts: ProviderTimeouts;
  private readonly poller?: ReadingsPoller;
  /** By device, and only for a few seconds. */
  private readonly snapshots = new Map<
    string,
    Promise<DeviceSnapshot | undefined>
  >();
  private unsubscribe?: () => void;

  constructor(
    private readonly provider: DeviceProvider,
    private readonly options: ConnectionOptions,
  ) {
    const { id, readings, title } = provider;
    this.id = id;
    this.title = title;
    this.timeouts = options.timeouts ?? DEFAULT_TIMEOUTS;
    this.poller =
      readings &&
      new ReadingsPoller({
        id,
        source: readings,
        logger: options.logger,
        staleAfterMs: options.staleAfterMs,
        onChange: deviceIds => this.sendState(deviceIds, ['sensor']),
      });
  }

  start() {
    try {
      // First, so that nothing is missed.
      this.unsubscribe = this.provider.subscribe?.(event => {
        try {
          this.receive(event);
        } catch (error) {
          this.warn('sent a wrong event', error);
        }
      });
    } catch (error) {
      this.warn("can't tell of changes", error);
    }
    this.poller?.start();
  }

  stop() {
    this.poller?.stop();
    this.snapshots.clear();
    try {
      this.unsubscribe?.();
    } catch (error) {
      this.warn('could not be stopped', error);
    }
  }

  async getInfo(): Promise<DeviceProviderInfo> {
    const { id, title } = this;
    try {
      const status = await withTimeout(
        () => this.provider.getStatus(),
        this.timeouts.readMs,
      );
      return { id, title, status };
    } catch (error) {
      this.warn('gave no status', error);
      return { id, title, status: 'unavailable' };
    }
  }

  /** By the provider's own ID of each. */
  async listDevices(): Promise<Map<string, DeviceDescription>> {
    const devices = await this.call('list devices', () =>
      this.provider.listDevices(),
    );
    return new Map(devices.map(device => [device.deviceId, device]));
  }

  async getStates(
    deviceIds: string[],
  ): Promise<ReadonlyMap<string, DeviceState | Error>> {
    const states = await this.call('get states', () =>
      this.provider.getStates(deviceIds),
    );
    // Once for each reason, as all devices often have the same.
    const reasons = new Map<string, Error>();
    return new Map(
      [...states].map(([deviceId, state]): [string, DeviceState | Error] => {
        if (!(state instanceof Error)) {
          return [deviceId, state];
        }
        const reason = `${state.name}: ${state.message}`;
        const error =
          reasons.get(reason) ?? this.toPublic('get some states', state);
        reasons.set(reason, error);
        return [deviceId, error];
      }),
    );
  }

  /** Whether readings are followed all the time, and so are with `getReadings`. */
  get hasReadings(): boolean {
    return this.poller !== undefined;
  }

  getReadings(deviceId: string): DeviceReadings | undefined {
    return this.poller?.get(deviceId);
  }

  get canChange(): boolean {
    return this.provider.setState !== undefined;
  }

  async setState(deviceId: string, change: DeviceChange): Promise<DeviceState> {
    return this.call(
      'change a device',
      () => this.provider.setState!(deviceId, change),
      { timeoutMs: this.timeouts.changeMs },
    );
  }

  get hasSnapshots(): boolean {
    return this.provider.camera !== undefined;
  }

  /**
   * Who asks within a few seconds gets the same image, so many at once are one request to
   * the vendor. It doesn't know who asks: check and audit each of them before.
   */
  getSnapshot(deviceId: string): Promise<DeviceSnapshot | undefined> {
    const shared = this.snapshots.get(deviceId);
    if (shared) {
      return shared;
    }
    const snapshot = this.call(
      'get a snapshot',
      async () => checkImage(await this.provider.camera!.getSnapshot(deviceId)),
      { timeoutMs: this.timeouts.changeMs },
    );
    this.snapshots.set(deviceId, snapshot);
    const forget = () => {
      if (this.snapshots.get(deviceId) === snapshot) {
        this.snapshots.delete(deviceId);
      }
    };
    // After an error, the next one tries again.
    snapshot.then(() => setTimeout(forget, SHARE_SNAPSHOT_MS).unref(), forget);
    return snapshot;
  }

  get hasLive(): boolean {
    return this.provider.camera?.live !== undefined;
  }

  async startLive(deviceId: string, offer: string): Promise<DeviceLiveSession> {
    return this.call(
      'start live video',
      () => this.provider.camera!.live!.start(deviceId, offer),
      {
        timeoutMs: this.timeouts.changeMs,
        // Nobody gets this one, so nobody could end it.
        onLate: ({ session }) => void this.endLive(session),
      },
    );
  }

  /** Never fails, as the vendor ends it by itself. */
  async endLive(session: string): Promise<void> {
    try {
      await withTimeout(
        () => this.provider.camera?.live?.end(session),
        this.timeouts.readMs,
      );
    } catch (error) {
      this.options.logger.debug('Could not end live video', error as Error);
    }
  }

  private receive(event: DeviceProviderEvent) {
    switch (event.type) {
      case 'devices':
        this.options.signals.sendDevices();
        break;
      case 'state':
        this.sendState(
          event.deviceIds,
          DEVICE_CAPABILITIES.filter(each => event.capabilities.includes(each)),
        );
        break;
      default:
        this.poller?.push(event.readings);
    }
  }

  private sendState(
    deviceIds: string[],
    capabilities: (typeof DEVICE_CAPABILITIES)[number][],
  ) {
    this.options.signals.sendState(
      deviceIds.map(deviceId => ({ provider: this.id, deviceId })),
      capabilities,
    );
  }

  private async call<T>(
    what: string,
    run: () => Promise<T>,
    options: { timeoutMs?: number; onLate?: (value: T) => void } = {},
  ): Promise<T> {
    try {
      return await withTimeout(
        run,
        options.timeoutMs ?? this.timeouts.readMs,
        options.onLate,
      );
    } catch (error) {
      throw this.toPublic(what, error);
    }
  }

  private toPublic(what: string, error: unknown): Error {
    if (PUBLIC_ERRORS.includes((error as Error)?.name)) {
      return error as Error;
    }
    this.warn(`could not ${what}`, error);
    // Without the reason, which can have an address.
    return new ServiceUnavailableError(`${this.title} is not available`);
  }

  private warn(what: string, error: unknown) {
    this.options.logger.warn(
      `The device provider '${this.id}' ${what}`,
      error as Error,
    );
  }
}

function checkImage(
  snapshot: DeviceSnapshot | undefined,
): DeviceSnapshot | undefined {
  if (snapshot && !/^image\//i.test(snapshot.contentType)) {
    throw new Error(`The snapshot is not an image: ${snapshot.contentType}`);
  }
  if (snapshot && snapshot.data.length > MAX_SNAPSHOT_BYTES) {
    throw new Error(`The snapshot is over ${MAX_SNAPSHOT_BYTES} bytes`);
  }
  return snapshot;
}

/** The providers that modules add. */
export class ProviderRegistry {
  private readonly providers = new Map<string, DeviceProvider>();

  add(provider: DeviceProvider) {
    const { id } = provider;
    if (!isDeviceProviderId(id)) {
      throw new TypeError(
        `Device provider ID must be up to 24 lowercase letters, digits and dashes: '${id}'`,
      );
    }
    if (this.providers.has(id)) {
      throw new Error(`There are two device providers with the ID '${id}'`);
    }
    pollIntervalOf(provider);
    this.providers.set(id, provider);
  }

  connect(options: ConnectionOptions): Map<string, ProviderConnection> {
    return new Map(
      [...this.providers].map(([id, provider]) => [
        id,
        new ProviderConnection(provider, options),
      ]),
    );
  }
}
