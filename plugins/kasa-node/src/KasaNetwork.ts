import { isDeepStrictEqual } from 'util';
import { LoggerService } from '@backstage/backend-plugin-api';
import {
  InputError,
  NotAllowedError,
  NotFoundError,
  ServiceUnavailableError,
} from '@backstage/errors';
import {
  KasaDevice,
  KasaEvent,
  KasaState,
  KasaStateChange,
  normalizeKasaStateChange,
} from '@beverts312/backstage-plugin-kasa-common';
import { KasaConfig } from './config';
import {
  DEFAULT_LIMITS,
  DeviceMovedError,
  KasaHost,
  KasaLimits,
} from './KasaHost';
import { Protection } from './protection';
import { DeviceInfo } from './sysinfo';

interface Waiting {
  change: KasaStateChange;
  result: Promise<KasaState>;
}

/** All devices in config, by their ID instead of their address. */
export class KasaNetwork {
  private readonly hosts: KasaHost[];
  private readonly protection: Protection;
  private readonly limits: KasaLimits;
  private readonly emit: (event: KasaEvent) => void;
  /** Changes that aren't being sent yet, by device ID. */
  private readonly waiting = new Map<string, Waiting>();
  /** Called whenever something may have changed. */
  private onUpdates: Array<() => void> = [];
  /** What listeners were last told about. */
  private known = {
    devices: [] as KasaDevice[],
    states: new Map<string, KasaState>(),
  };

  constructor(options: {
    config: KasaConfig;
    logger: LoggerService;
    emit: (event: KasaEvent) => void;
    limits?: Partial<KasaLimits>;
  }) {
    const { config, logger } = options;
    this.emit = options.emit;
    this.limits = { ...DEFAULT_LIMITS, ...options.limits };
    this.protection = new Protection(config.protections, logger);
    this.hosts = config.addresses.map(address => {
      const host: KasaHost = new KasaHost({
        address,
        logger,
        limits: this.limits,
        pollIntervalMs: config.pollIntervalMs,
        onUpdate: previousId => this.onUpdate(host, previousId),
      });
      return host;
    });
  }

  start() {
    this.hosts.forEach(host => host.start());
  }

  stop() {
    this.hosts.forEach(host => host.stop());
  }

  listHosts() {
    return this.hosts.map(host => host.getStatus());
  }

  async listDevices(): Promise<KasaDevice[]> {
    await this.until(() => this.hosts.every(host => host.isSettled));
    return this.currentDevices();
  }

  async getState(deviceId: string): Promise<KasaState> {
    await this.find(deviceId);
    return this.currentStates().get(deviceId)!;
  }

  async setState(deviceId: string, input: KasaStateChange): Promise<KasaState> {
    const change = normalizeKasaStateChange(input);
    const { host, info } = await this.find(deviceId);
    // Before it waits for its turn, so that a refusal is quick.
    this.getTargets(info, deviceId, change);

    const waiting = this.waiting.get(deviceId);
    if (waiting) {
      // The later one wins, and a normalized one always says whether it is on.
      waiting.change =
        change.on === false ? change : { ...waiting.change, ...change };
      return waiting.result;
    }
    const entry: Waiting = {
      change,
      result: this.send(host, info.deviceId, deviceId),
    };
    this.waiting.set(deviceId, entry);
    return entry.result;
  }

  private async send(
    first: KasaHost,
    hostDeviceId: string,
    deviceId: string,
  ): Promise<KasaState> {
    let change: KasaStateChange | undefined;
    const attempt = (host: KasaHost) =>
      host.change(hostDeviceId, info => {
        // Only when its turn comes, so that later changes can be merged.
        change ??= this.takeWaiting(deviceId);
        return { change, targets: this.getTargets(info, deviceId, change) };
      });
    try {
      await attempt(first).catch(async error => {
        if (!(error instanceof DeviceMovedError)) {
          throw error;
        }
        await Promise.all(this.hosts.map(host => host.poll()));
        const moved = this.look(deviceId);
        if (!moved) {
          throw error;
        }
        await attempt(moved.host);
      });
    } catch (error) {
      if (error instanceof DeviceMovedError) {
        throw new ServiceUnavailableError(
          'Another Kasa device is at the address of this one now',
        );
      }
      throw error;
    } finally {
      // If it never got its turn.
      if (!change) this.waiting.delete(deviceId);
    }
    return this.getState(deviceId);
  }

  private takeWaiting(deviceId: string): KasaStateChange {
    const { change } = this.waiting.get(deviceId)!;
    this.waiting.delete(deviceId);
    return change;
  }

  /**
   * The outlets to switch, or `[undefined]` for a device without. Throws if it
   * must not be changed, or can't be in this way.
   */
  private getTargets(
    info: DeviceInfo,
    deviceId: string,
    change: KasaStateChange,
  ): Array<string | undefined> {
    const index = info.outlets.findIndex(o => o.deviceId === deviceId);
    const isOutlet = index >= 0;
    if (!isOutlet && deviceId !== info.deviceId) {
      throw new NotFoundError(`Kasa ${info.name} has no such outlet`);
    }
    const name = isOutlet ? info.outlets[index].name : info.name;
    if (this.protection.isProtected(info, isOutlet ? index + 1 : undefined)) {
      const isWholeStrip = info.outlets.length && !isOutlet;
      throw new NotAllowedError(
        `Kasa ${name} is protected in the config${
          isWholeStrip ? ', or one of its outlets is' : ''
        }, so it can't be switched here`,
      );
    }
    if (change.brightness !== undefined && info.brightness === undefined) {
      throw new InputError(`Kasa ${name} does not support brightness`);
    }
    if (isOutlet) {
      return [info.outlets[index].commandId];
    }
    return info.outlets.length
      ? info.outlets.map(({ commandId }) => commandId)
      : [undefined];
  }

  /** The hosts with a known device, without one that has moved elsewhere. */
  private current(): Array<{ host: KasaHost; info: DeviceInfo }> {
    const latest = new Map<string, { host: KasaHost; info: DeviceInfo }>();
    for (const host of this.hosts) {
      const { info } = host;
      const other = info && latest.get(info.deviceId);
      if (info && (!other || host.seenAt! > other.host.seenAt!)) {
        latest.set(info.deviceId, { host, info });
      }
    }
    return [...latest.values()];
  }

  private look(deviceId: string) {
    return this.current().find(
      ({ info }) =>
        info.deviceId === deviceId ||
        info.outlets.some(outlet => outlet.deviceId === deviceId),
    );
  }

  private async find(deviceId: string) {
    await this.until(
      () =>
        Boolean(this.look(deviceId)) ||
        this.hosts.every(host => host.isSettled),
    );
    const found = this.look(deviceId);
    if (!found) {
      if (this.hosts.some(host => !host.info)) {
        throw new ServiceUnavailableError(
          'Not every Kasa device has answered yet, and this may be one of them',
        );
      }
      throw new NotFoundError(`There is no Kasa device '${deviceId}'`);
    }
    return found;
  }

  private currentDevices(): KasaDevice[] {
    return this.current().flatMap(({ info }) => {
      const shared = {
        model: info.model,
        ...(info.macAddress && { macAddress: info.macAddress }),
        ...(info.firmware && { firmware: info.firmware }),
        ...(info.hardware && { hardware: info.hardware }),
      };
      return [
        {
          deviceId: info.deviceId,
          type: info.type,
          name: info.name,
          ...shared,
          dimmable: info.brightness !== undefined,
          protected: this.protection.isProtected(info),
        },
        ...info.outlets.map((outlet, i) => ({
          deviceId: outlet.deviceId,
          type: 'outlet' as const,
          name: outlet.name,
          ...shared,
          dimmable: false,
          protected: this.protection.isProtected(info, i + 1),
          stripId: info.deviceId,
          outlet: i + 1,
        })),
      ];
    });
  }

  private currentStates(): Map<string, KasaState> {
    return new Map(
      this.current().flatMap(({ host, info }) => {
        const reachable = host.isReachable;
        const { on, brightness } = info;
        return [
          [
            info.deviceId,
            { on, ...(brightness !== undefined && { brightness }), reachable },
          ] as [string, KasaState],
          ...info.outlets.map((outlet): [string, KasaState] => [
            outlet.deviceId,
            { on: outlet.on, reachable },
          ]),
        ];
      }),
    );
  }

  private onUpdate(host: KasaHost, previousId?: string) {
    this.onUpdates.splice(0).forEach(resolve => resolve());
    if (previousId && previousId !== host.info?.deviceId) {
      // Addresses may have been swapped. Until the others are asked, the device
      // that was here seems to be gone.
      void Promise.all(
        this.hosts.filter(other => other !== host).map(other => other.poll()),
      ).then(
        () => this.publish(),
        () => {},
      );
      return;
    }
    this.publish();
  }

  /** Tells listeners what is different since the last time. */
  private publish() {
    if (this.hosts.every(({ info }) => info)) {
      this.protection.check(this.current().map(({ info }) => info));
    }
    const devices = this.currentDevices();
    const states = this.currentStates();
    const previous = this.known;
    this.known = { devices, states };
    if (!isDeepStrictEqual(devices, previous.devices)) {
      this.emit({ type: 'devices' });
    }
    const deviceIds = [...states.keys()].filter(
      id => !isDeepStrictEqual(states.get(id), previous.states.get(id)),
    );
    if (deviceIds.length) {
      this.emit({ type: 'state', deviceIds });
    }
  }

  /** Waits, but not for longer than a device has to answer. */
  private async until(isDone: () => boolean) {
    const deadline = performance.now() + this.limits.timeoutMs;
    while (!isDone()) {
      const left = deadline - performance.now();
      if (left <= 0) {
        return;
      }
      await new Promise<void>(resolve => {
        const timer = setTimeout(resolve, left);
        this.onUpdates.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }
}
