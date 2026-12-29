import { setTimeout as setTimeoutAsync } from 'timers/promises';
import { LoggerService } from '@backstage/backend-plugin-api';
import { ServiceUnavailableError } from '@backstage/errors';
import { KasaStateChange } from '@beverts312/backstage-plugin-kasa-common';
import { KasaAddress } from './address';
import { KasaCommandError } from './errors';
import { KasaConnection } from './KasaConnection';
import { DeviceInfo } from './sysinfo';

export interface KasaLimits {
  /** For connecting, and for each answer. */
  timeoutMs: number;
  /** The longest time between attempts to reach a device that is offline. */
  maxRetryMs: number;
}

export const DEFAULT_LIMITS: KasaLimits = {
  timeoutMs: 5_000,
  maxRetryMs: 60_000,
};

/** What to do to a device. */
export interface KasaPlan {
  change: KasaStateChange;
  /** The IDs of the outlets to switch. Not used for a device without. */
  targets: string[];
}

const messageOf = (error: unknown) =>
  (error as Error | undefined)?.message || String(error);

/** Keeps a connection to one device, and what it last said of itself. */
export class KasaHost {
  /** For messages. */
  name: string;
  info?: DeviceInfo;
  /** When it last answered. */
  seenAt?: Date;

  private readonly abort = new AbortController();
  private connection?: KasaConnection;
  private address?: KasaAddress;
  private connected = false;
  /** Why it is offline, as last logged. */
  private error?: string;
  /** Ends the time between polls. */
  private wake?: AbortController;
  /** Polls in a row that failed. */
  private failures = 0;
  /** The last thing that was started. Everything is done one by one. */
  private last: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly options: {
      address?: KasaAddress;
      /** What the device has to say that its MAC address is. */
      macAddress: string;
      name: string;
      pollIntervalMs: number;
      limits: KasaLimits;
      logger: LoggerService;
      onUpdate: () => void;
    },
  ) {
    this.name = options.name;
    this.address = options.address;
  }

  get isReachable(): boolean {
    return this.connected;
  }

  start() {
    void this.run();
  }

  stop() {
    this.abort.abort();
    this.connection?.close();
    this.wake?.abort();
  }

  /** Asks the device for its state. Doesn't throw if it can't be reached. */
  poll(): Promise<void> {
    return this.inTurn(async () => {
      try {
        await this.read();
      } catch (error) {
        this.onFailure(error);
      }
    });
  }

  /** Used from the next poll or change on. */
  setAddress(address: KasaAddress) {
    const { host, port } = this.address ?? {};
    if (address.host !== host || address.port !== port) {
      this.address = address;
      this.failures = 0;
      this.wake?.abort();
    }
  }

  /**
   * Changes the device or some of its outlets. First the device is read, over
   * the connection that is used for the change: it may not be the one that was
   * here before. `plan` is then given what it says now, and can refuse.
   *
   * What isn't different is not sent.
   */
  change(plan: (info: DeviceInfo) => KasaPlan): Promise<void> {
    return this.inTurn(async () => {
      let info: DeviceInfo;
      try {
        info = await this.read();
      } catch (error) {
        this.onFailure(error);
        throw new ServiceUnavailableError(
          `Kasa ${this.where} can't be reached: ${messageOf(error)}`,
        );
      }
      const { change, targets } = plan(info);
      const { brightness, on } = change;
      if (brightness !== undefined && brightness !== info.brightness) {
        await this.send(
          connection => connection.setBrightness(brightness),
          now => ({ ...now, brightness }),
          now => now.brightness === brightness,
        );
      }
      if (on === undefined) {
        return;
      }
      for (const outletId of info.outlets.length ? targets : [undefined]) {
        const isOn = (now: DeviceInfo) =>
          outletId === undefined
            ? now.on
            : now.outlets.find(({ commandId }) => commandId === outletId)?.on;
        if (isOn(this.info!) === on) {
          continue;
        }
        await this.send(
          connection => connection.setOn(on, outletId),
          now => {
            if (outletId === undefined) {
              return { ...now, on };
            }
            const outlets = now.outlets.map(outlet =>
              outlet.commandId === outletId ? { ...outlet, on } : outlet,
            );
            return { ...now, outlets, on: outlets.some(outlet => outlet.on) };
          },
          now => isOn(now) === on,
        );
      }
    });
  }

  /**
   * Sends one command. If its answer gets lost, it may or may not have worked.
   * It is not sent again, but the device is asked.
   */
  private async send(
    command: (connection: KasaConnection) => Promise<void>,
    apply: (info: DeviceInfo) => DeviceInfo,
    hasWorked: (info: DeviceInfo) => boolean | undefined,
  ) {
    const { name } = this;
    try {
      await command(this.connection!);
    } catch (error) {
      if (error instanceof KasaCommandError) {
        throw new KasaCommandError(`Kasa ${name}: ${error.message}`);
      }
      try {
        if (hasWorked(await this.read())) {
          return;
        }
      } catch (readError) {
        this.onFailure(readError);
      }
      throw new ServiceUnavailableError(
        `Lost the connection to Kasa ${name} while changing it: ${messageOf(
          error,
        )}`,
      );
    }
    this.info = apply(this.info!);
    this.options.onUpdate();
  }

  private async read(): Promise<DeviceInfo> {
    this.abort.signal.throwIfAborted();
    const isReused = this.connection && !this.connection.isClosed;
    try {
      return this.onInfo(await (await this.connect()).getInfo());
    } catch (error) {
      this.connection?.close();
      if (!isReused || this.abort.signal.aborted) {
        throw error;
      }
      // The device may have dropped it since the last time.
      return this.onInfo(await (await this.connect()).getInfo());
    }
  }

  private async connect(): Promise<KasaConnection> {
    const { address } = this;
    if (!address) {
      throw new Error('its address is not known');
    }
    if (this.connection?.address !== address) {
      this.connection?.close();
    }
    if (!this.connection || this.connection.isClosed) {
      const { timeoutMs } = this.options.limits;
      this.connection = await KasaConnection.open(address, timeoutMs);
      if (this.abort.signal.aborted) {
        this.connection.close();
      }
    }
    return this.connection;
  }

  private onInfo(info: DeviceInfo): DeviceInfo {
    if (info.macAddress !== this.options.macAddress) {
      throw new Error(
        info.macAddress
          ? 'another Kasa device is at its address'
          : 'it does not say its MAC address',
      );
    }
    if (!this.connected) {
      this.options.logger.info(
        `Connected to Kasa ${this.where}, a ${info.model}`,
      );
    }
    this.info = info;
    this.seenAt = new Date();
    this.connected = true;
    this.error = undefined;
    this.failures = 0;
    this.options.onUpdate();
    return info;
  }

  private onFailure(error: unknown) {
    this.connection?.close();
    if (this.abort.signal.aborted) {
      return;
    }
    this.failures++;
    // Often just a hiccup of the Wi-Fi, so it gets a second chance.
    if (this.connected && this.failures < 2) {
      return;
    }
    const message = messageOf(error);
    if (this.error !== message) {
      this.options.logger.warn(`Kasa ${this.where} is offline: ${message}`);
    }
    this.connected = false;
    this.error = message;
    this.options.onUpdate();
  }

  private get where() {
    const { name } = this;
    return this.address ? `${name} at ${this.address.host}` : name;
  }

  private async run() {
    const { pollIntervalMs, limits } = this.options;
    const { signal } = this.abort;
    while (!signal.aborted) {
      const { address } = this;
      await this.poll();
      if (signal.aborted || this.address !== address) {
        continue;
      }
      const waitMs = this.isReachable
        ? pollIntervalMs
        : Math.min(
            Math.max(limits.maxRetryMs, pollIntervalMs),
            pollIntervalMs * 2 ** Math.min(Math.max(this.failures - 1, 0), 10),
          );
      // Rejects when aborted, which is just another reason to wake up.
      this.wake = new AbortController();
      await setTimeoutAsync(waitMs, undefined, {
        signal: this.wake.signal,
      }).catch(() => {});
    }
  }

  private inTurn<T>(action: () => Promise<T>): Promise<T> {
    const result = this.last.then(action);
    this.last = result.catch(() => {});
    return result;
  }
}
