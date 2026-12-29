import { setTimeout as sleep } from 'timers/promises';
import { LoggerService } from '@backstage/backend-plugin-api';
import { NotFoundError } from '@backstage/errors';
import {
  NestEvent,
  NestState,
  NestStateChange,
  NestThermostat,
} from '@beverts312/backstage-plugin-nest-common';
import { NestConfig } from './config';
import { stopped } from './errors';
import { ApiDevice, ApiEvent, deviceIdOf, THERMOSTAT_TYPE } from './google';
import { GoogleClient } from './GoogleClient';
import { DEFAULT_LIMITS, NestLimits } from './limits';
import { Thermostat } from './Thermostat';
import { NestKnownState } from './types';
import { WindowLimiter } from './WindowLimiter';

/** The thermostats of one Google account, and a copy of what they report. */
export class NestHome {
  private readonly abort = new AbortController();
  private readonly config: NestConfig;
  private readonly limits: NestLimits;
  private readonly logger: LoggerService;
  private readonly emit: (event: NestEvent) => void;
  private readonly client: GoogleClient;
  private readonly reads: WindowLimiter;
  private readonly accountLimiter: WindowLimiter;
  /** Devices that aren't thermostats, whose events mean nothing here. */
  private others = new Set<string>();
  private thermostats?: Map<string, Thermostat>;
  private readAt = -Infinity;
  /** Read again after this, however new `readAt` is. */
  private expiresAt = Infinity;
  /** Whether the last reading failed, so that what is known can't be trusted. */
  private readFailed = false;
  private reading?: Promise<Map<string, Thermostat>>;
  /** Whether events come in, so that what is known stays right. */
  private live = false;
  /** Whether Google told about a thermostat since the start. */
  private heard = false;
  private startedAt = Infinity;

  constructor(options: {
    config: NestConfig;
    logger: LoggerService;
    emit: (event: NestEvent) => void;
    limits?: Partial<NestLimits>;
  }) {
    const limits = { ...DEFAULT_LIMITS, ...options.limits };
    const { signal } = this.abort;
    this.config = options.config;
    this.limits = limits;
    this.logger = options.logger;
    this.emit = options.emit;
    this.client = new GoogleClient(options.config, limits, signal);
    this.reads = new WindowLimiter(limits.reads, limits.maxWaitMs, signal);
    this.accountLimiter = new WindowLimiter(
      limits.account,
      limits.maxWaitMs,
      signal,
    );
  }

  start() {
    if (this.config.events) {
      this.startedAt = Date.now();
      void this.listen();
    }
  }

  stop() {
    this.abort.abort();
  }

  async listDevices(): Promise<NestThermostat[]> {
    const thermostats = await this.getThermostats();
    return [...thermostats.values()].map(({ thermostat }) => thermostat);
  }

  async getState(deviceId: string): Promise<NestState> {
    return (await this.find(deviceId)).state;
  }

  async getKnownStates(): Promise<NestKnownState[]> {
    const isKnown =
      this.thermostats &&
      !this.readFailed &&
      performance.now() < this.readAt + this.limits.resyncMs;
    const thermostats =
      isKnown && !this.abort.signal.aborted
        ? this.thermostats!
        : await this.getThermostats();
    return [...thermostats].map(([deviceId, { state, observedAt }]) => ({
      deviceId,
      state,
      ...(observedAt && { observedAt }),
    }));
  }

  async setState(
    deviceId: string,
    change: NestStateChange,
  ): Promise<NestState> {
    return (await this.find(deviceId)).setState(change);
  }

  private async find(deviceId: string): Promise<Thermostat> {
    const thermostat = (await this.getThermostats()).get(deviceId);
    if (!thermostat) {
      throw new NotFoundError(`Nest has no thermostat '${deviceId}'`);
    }
    return thermostat;
  }

  private isFresh(): boolean {
    const now = performance.now();
    const { resyncMs, stateMs } = this.limits;
    return (
      now < this.expiresAt &&
      now < this.readAt + (this.live ? resyncMs : stateMs)
    );
  }

  /** Asks Google only if what is known is too old. */
  private async getThermostats(): Promise<Map<string, Thermostat>> {
    if (this.abort.signal.aborted) {
      throw stopped();
    }
    if (this.thermostats && this.isFresh()) {
      return this.thermostats;
    }
    this.reading ??= this.read()
      .catch(error => {
        this.readFailed = true;
        throw error;
      })
      .finally(() => {
        this.reading = undefined;
      });
    return this.reading;
  }

  private async read(): Promise<Map<string, Thermostat>> {
    await this.reads.take();
    const startedAt = performance.now();
    const previous = this.thermostats;
    const revisions = new Map(
      [...(previous ?? [])].map(([id, { revision }]) => [id, revision]),
    );
    const { devices, at } = await this.client.listDevices();
    const thermostats = new Map<string, Thermostat>();
    const others = new Set<string>();
    for (const device of devices) {
      const id = deviceIdOf(device.name);
      const known = previous?.get(id);
      if (device.type !== THERMOSTAT_TYPE) {
        others.add(id);
      } else if (known) {
        // It can be from before a change that was made meanwhile.
        if (known.revision === revisions.get(id)) {
          known.read(device, at);
        }
        thermostats.set(id, known);
      } else {
        thermostats.set(id, this.toThermostat(id, device, at));
      }
    }
    this.thermostats = thermostats;
    this.others = others;
    this.readAt = startedAt;
    this.readFailed = false;
    if (this.expiresAt <= startedAt) {
      this.expiresAt = Infinity;
    }
    for (const thermostat of thermostats.values()) {
      thermostat.publish();
    }
    if (
      previous &&
      (previous.size !== thermostats.size ||
        [...thermostats.keys()].some(id => !previous.has(id)))
    ) {
      this.emit({ type: 'devices' });
    }
    return thermostats;
  }

  private toThermostat(id: string, device: ApiDevice, at: number): Thermostat {
    return new Thermostat(device.name, device, at, {
      client: this.client,
      limits: this.config.limits,
      limiter: new WindowLimiter(
        this.limits.thermostat,
        this.limits.maxWaitMs,
        this.abort.signal,
      ),
      accountLimiter: this.accountLimiter,
      onChange: what => {
        if (what.state) {
          this.emit({ type: 'state', deviceIds: [id] });
        }
        if (what.thermostat) {
          this.emit({ type: 'devices' });
        }
      },
      onUncertain: failed => {
        this.expiresAt = Math.min(
          this.expiresAt,
          performance.now() + (failed ? 0 : this.limits.settleMs),
        );
      },
    });
  }

  /**
   * Follows Google's events until the service stops. A subscription can be read
   * even if Google sends nothing to its topic, so that says little: events are
   * only relied on after the first one.
   */
  private async listen() {
    const { signal } = this.abort;
    let retryMs = this.limits.retryMs;
    let failed = false;
    let waiting = false;
    while (!signal.aborted) {
      const startedAt = performance.now();
      let waitMs = this.limits.pullMs;
      try {
        // Google sends no events until the devices were read once.
        if (
          this.live ||
          !this.thermostats ||
          performance.now() >= this.expiresAt
        ) {
          await this.getThermostats();
        }
        const pulledAt = Date.now();
        const { events, ackIds } = await this.client.pullEvents();
        if (failed) {
          // Some events may never come, so start over from a full reading.
          this.expiresAt = performance.now();
          await this.getThermostats();
          if (this.heard) {
            this.logger.info('Nest events come in again');
          }
        }
        failed = false;
        retryMs = this.limits.retryMs;
        this.handle(events, pulledAt);
        this.live = this.heard;
        if (!this.heard && !waiting) {
          waiting = true;
          this.logger.info(
            'Waiting for the first Nest event. Until then, states can be old',
          );
        }
        if (ackIds.length) {
          await this.client.acknowledge(ackIds);
        }
        waitMs -= performance.now() - startedAt;
      } catch (error) {
        if (signal.aborted) {
          return;
        }
        if (!failed) {
          this.logger.warn(
            `Nest events do not come in, so states can be old: ${
              (error as Error).message
            }`,
          );
        }
        this.live = false;
        failed = true;
        waitMs = retryMs;
        retryMs = Math.min(retryMs * 2, this.limits.maxRetryMs);
      }
      if (waitMs > 0) {
        await sleep(waitMs, undefined, { signal }).catch(() => {});
      }
    }
  }

  private handle(events: ApiEvent[], pulledAt: number) {
    const changed = new Set<Thermostat>();
    for (const { timestamp, resourceUpdate, relationUpdate } of events) {
      const at = Date.parse(timestamp ?? '');
      if (Number.isNaN(at)) {
        continue;
      }
      if (relationUpdate) {
        this.expiresAt = performance.now();
      }
      if (resourceUpdate?.name && resourceUpdate.traits) {
        const id = deviceIdOf(resourceUpdate.name);
        const thermostat = this.thermostats?.get(id);
        if (thermostat) {
          thermostat.apply(resourceUpdate.traits, at);
          changed.add(thermostat);
          // An older one can be from before the topic was disconnected.
          if (!this.heard && at >= this.startedAt) {
            this.heard = true;
            this.logger.info('Nest events come in');
            if (!this.isFresh()) {
              // Something can have changed before events came in.
              this.expiresAt = performance.now();
            }
          }
        } else if (!this.others.has(id)) {
          // A new one. Once is enough, if reading does not give it.
          this.expiresAt = performance.now();
          this.others.add(id);
        }
      }
    }
    // Google would have told of anything else that changed.
    if (this.heard && performance.now() < this.expiresAt) {
      this.thermostats?.forEach(thermostat => thermostat.confirm(pulledAt));
    }
    changed.forEach(thermostat => thermostat.publish());
  }
}
