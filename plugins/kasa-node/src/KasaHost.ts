import { setTimeout as setTimeoutAsync } from 'timers/promises';
import { LoggerService } from '@backstage/backend-plugin-api';
import { ServiceUnavailableError } from '@backstage/errors';
import { KasaStateChange } from '@beverts312/backstage-plugin-kasa-common';
import { KasaAddress } from './config';
import { KasaCommandError } from './errors';
import { KasaConnection } from './KasaConnection';
import { DeviceInfo } from './sysinfo';
import { KasaHostStatus } from './types';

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
  /** The outlets to switch, or `[undefined]` for a device without. */
  targets: Array<string | undefined>;
}

/** The address now has another device than the one that was asked for. */
export class DeviceMovedError extends Error {}

const messageOf = (error: unknown) =>
  (error as Error | undefined)?.message || String(error);

/** Keeps a connection to one address, and what the device there last said. */
export class KasaHost {
  readonly name: string;
  /** The device that was last there. */
  info?: DeviceInfo;
  /** When it last answered, to find out who has the latest. */
  seenAt?: Date;

  private readonly abort = new AbortController();
  private connection?: KasaConnection;
  private status: KasaHostStatus['connection'] = 'connecting';
  private error?: string;
  /** Polls in a row that failed. */
  private failures = 0;
  /** The last thing that was started. Everything is done one by one. */
  private last: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly options: {
      address: KasaAddress;
      pollIntervalMs: number;
      limits: KasaLimits;
      logger: LoggerService;
      /** `previousId` is that of the device that was there before. */
      onUpdate: (previousId?: string) => void;
    },
  ) {
    this.name = options.address.host;
  }

  get isReachable(): boolean {
    return this.status === 'connected';
  }

  /** Whether it answered, or failed to, since the start. */
  get isSettled(): boolean {
    return this.status !== 'connecting';
  }

  start() {
    void this.run();
  }

  stop() {
    this.abort.abort();
    this.connection?.close();
  }

  getStatus(): KasaHostStatus {
    return {
      host: this.name,
      connection: this.status,
      ...(this.info && { deviceId: this.info.deviceId }),
      ...(this.error !== undefined && { error: this.error }),
      ...(this.seenAt && { lastSeenAt: this.seenAt.toISOString() }),
      ...(this.isReachable &&
        this.info?.signalDbm !== undefined && {
          signalDbm: this.info.signalDbm,
        }),
    };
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

  /**
   * Changes the device or some of its outlets. First the device is read, over
   * the connection that is used for the change: it may not be the one that was
   * here before. `plan` is then given what it says now, and can refuse.
   *
   * What isn't different is not sent.
   */
  change(
    deviceId: string,
    plan: (info: DeviceInfo) => KasaPlan,
  ): Promise<void> {
    return this.inTurn(async () => {
      let info: DeviceInfo;
      try {
        info = await this.read();
      } catch (error) {
        this.onFailure(error);
        throw new ServiceUnavailableError(
          `The Kasa device at ${this.name} can't be reached: ${messageOf(
            error,
          )}`,
        );
      }
      if (info.deviceId !== deviceId) {
        throw new DeviceMovedError();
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
      for (const outletId of targets) {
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
    const { deviceId, name } = this.info!;
    try {
      await command(this.connection!);
    } catch (error) {
      if (error instanceof KasaCommandError) {
        throw new KasaCommandError(`Kasa ${name}: ${error.message}`);
      }
      try {
        const now = await this.read();
        if (now.deviceId === deviceId && hasWorked(now)) {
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
    if (!this.connection || this.connection.isClosed) {
      const { address, limits } = this.options;
      this.connection = await KasaConnection.open(address, limits.timeoutMs);
      if (this.abort.signal.aborted) {
        this.connection.close();
      }
    }
    return this.connection;
  }

  private onInfo(info: DeviceInfo): DeviceInfo {
    const previousId = this.info?.deviceId;
    if (!this.isReachable) {
      this.options.logger.info(
        `Connected to Kasa ${info.model} at ${this.name}`,
      );
    }
    this.info = info;
    this.seenAt = new Date();
    this.status = 'connected';
    this.error = undefined;
    this.failures = 0;
    this.options.onUpdate(previousId);
    return info;
  }

  private onFailure(error: unknown) {
    this.connection?.close();
    if (this.abort.signal.aborted) {
      return;
    }
    this.failures++;
    // Often just a hiccup of the Wi-Fi, so it gets a second chance.
    if (this.isReachable && this.failures < 2) {
      return;
    }
    const message = messageOf(error);
    if (this.error !== message) {
      this.options.logger.warn(
        `The Kasa device at ${this.name} is offline: ${message}`,
      );
    }
    this.status = 'offline';
    this.error = message;
    this.options.onUpdate(this.info?.deviceId);
  }

  private async run() {
    const { pollIntervalMs, limits } = this.options;
    const { signal } = this.abort;
    while (!signal.aborted) {
      await this.poll().catch(() => {});
      const waitMs = this.isReachable
        ? pollIntervalMs
        : Math.min(
            Math.max(limits.maxRetryMs, pollIntervalMs),
            pollIntervalMs * 2 ** Math.min(this.failures - 1, 10),
          );
      // Rejects when aborted, which is just another reason to wake up.
      await setTimeoutAsync(waitMs, undefined, { signal }).catch(() => {});
    }
  }

  private inTurn<T>(action: () => Promise<T>): Promise<T> {
    const result = this.last.then(action);
    this.last = result.catch(() => {});
    return result;
  }
}
