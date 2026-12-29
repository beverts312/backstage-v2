import { isDeepStrictEqual } from 'util';
import { LoggerService } from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import {
  KasaDevice,
  KasaEvent,
  KasaStateChange,
  normalizeKasaStateChange,
} from '@beverts312/backstage-plugin-kasa-common';
import { parseAddress } from './address';
import { DEFAULT_LIMITS, KasaHost, KasaLimits } from './KasaHost';
import { DeviceInfo } from './sysinfo';
import { KasaDeviceSource } from './types';

interface Entry {
  source: KasaDeviceSource;
  host: KasaHost;
}

interface Waiting {
  change: KasaStateChange;
  result: Promise<KasaDevice>;
}

/**
 * Whether something must not be switched. Without an outlet, this is about the
 * whole device, and switching a strip switches each of its outlets. In doubt, it
 * is protected.
 */
function isProtected(
  { protected: value }: KasaDeviceSource,
  info?: DeviceInfo,
  outlet?: number,
): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  return (
    value.length > 0 &&
    (outlet === undefined ||
      value.includes(outlet) ||
      hasUnknownOutlet(value, info))
  );
}

/** Then the wrong number was given, and it isn't known which was meant. */
function hasUnknownOutlet(outlets: number[], info?: DeviceInfo) {
  return outlets.some(n => !info?.outlets[n - 1]);
}

/** All devices, by their entity. */
export class KasaNetwork {
  private readonly entries = new Map<string, Entry>();
  /** Changes that aren't being sent yet, by device and outlet. */
  private readonly waiting = new Map<string, Waiting>();
  /** What listeners were last told about. */
  private known = new Map<string, object>();
  private readonly warned = new Set<string>();

  constructor(
    private readonly options: {
      pollIntervalMs: number;
      logger: LoggerService;
      emit: (event: KasaEvent) => void;
      limits?: Partial<KasaLimits>;
    },
  ) {}

  stop() {
    this.entries.forEach(({ host }) => host.stop());
  }

  setDevices(sources: KasaDeviceSource[]) {
    const { limits, logger, pollIntervalMs } = this.options;
    const wanted = new Map(sources.map(source => [source.entityRef, source]));
    for (const [entityRef, { source, host }] of this.entries) {
      if (wanted.get(entityRef)?.macAddress !== source.macAddress) {
        host.stop();
        this.entries.delete(entityRef);
      }
    }
    for (const [entityRef, source] of wanted) {
      const address = source.host ? parseAddress(source.host) : undefined;
      const entry = this.entries.get(entityRef);
      if (entry) {
        entry.source = source;
        entry.host.name = source.name;
        if (address) {
          entry.host.setAddress(address);
        }
      } else {
        const host = new KasaHost({
          address,
          macAddress: source.macAddress,
          name: source.name,
          logger,
          limits: { ...DEFAULT_LIMITS, ...limits },
          pollIntervalMs,
          onUpdate: () => this.publish(),
        });
        this.entries.set(entityRef, { source, host });
        host.start();
      }
    }
    this.publish();
  }

  listDevices(): KasaDevice[] {
    return [...this.entries.values()].map(entry => this.toDevice(entry));
  }

  async setState(
    entityRef: string,
    input: KasaStateChange,
  ): Promise<KasaDevice> {
    const change = normalizeKasaStateChange(input);
    const entry = this.entries.get(entityRef);
    if (!entry) {
      throw new NotFoundError(`There is no Kasa device '${entityRef}'`);
    }
    // Before it waits for its turn, so that a refusal is quick.
    this.check(entry, change);

    const key = JSON.stringify([entityRef, change.outlet]);
    const waiting = this.waiting.get(key);
    if (waiting) {
      // The later one wins, and a normalized one always says whether it is on.
      waiting.change =
        change.on === false ? change : { ...waiting.change, ...change };
      return waiting.result;
    }
    const added: Waiting = { change, result: this.send(entry, key) };
    this.waiting.set(key, added);
    return added.result;
  }

  private async send(entry: Entry, key: string): Promise<KasaDevice> {
    let hadTurn = false;
    try {
      await entry.host.change(info => {
        // Only when its turn comes, so that later changes can be merged.
        const { change } = this.waiting.get(key)!;
        this.waiting.delete(key);
        hadTurn = true;
        this.check(entry, change, info);
        const { outlet } = change;
        const outlets = info.outlets.map(({ commandId }) => commandId);
        return {
          change,
          targets: outlet === undefined ? outlets : [outlets[outlet - 1]],
        };
      });
    } finally {
      if (!hadTurn) this.waiting.delete(key);
    }
    return this.toDevice(entry);
  }

  /** Throws if a device must not be changed, or can't be in this way. */
  private check(
    { source, host }: Entry,
    { brightness, outlet }: KasaStateChange,
    info: DeviceInfo | undefined = host.info,
  ) {
    const { name } = source;
    if (info && outlet !== undefined && !info.outlets[outlet - 1]) {
      throw new InputError(`Kasa ${name} has no outlet ${outlet}`);
    }
    if (info && brightness !== undefined && info.brightness === undefined) {
      throw new InputError(`Kasa ${name} does not support brightness`);
    }
    // Before it has answered, the outlets can only be checked in its turn.
    if (
      isProtected(source, info, outlet) &&
      (info || outlet === undefined || source.protected === true)
    ) {
      let what = name;
      if (outlet !== undefined) {
        what = `${name}, outlet ${outlet},`;
      } else if (source.protected !== true) {
        what = `An outlet of Kasa ${name}`;
      }
      throw new NotAllowedError(
        `${what} is protected, so it can't be switched here`,
      );
    }
  }

  private toDevice({ source, host }: Entry): KasaDevice {
    const { info, seenAt } = host;
    return {
      entityRef: source.entityRef,
      name: source.name,
      protected: isProtected(source, info),
      reachable: host.isReachable,
      ...(seenAt && { lastSeenAt: seenAt.toISOString() }),
      ...(info && {
        type: info.type,
        model: info.model,
        ...(info.firmware && { firmware: info.firmware }),
        ...(info.hardware && { hardware: info.hardware }),
        ...(host.isReachable &&
          info.signalDbm !== undefined && { signalDbm: info.signalDbm }),
        on: info.on,
        ...(info.brightness !== undefined && { brightness: info.brightness }),
        ...(info.outlets.length && {
          outlets: info.outlets.map(({ name, on }, i) => ({
            outlet: i + 1,
            name,
            on,
            protected: isProtected(source, info, i + 1),
          })),
        }),
      }),
    };
  }

  /** Tells listeners what is different since the last time. */
  private publish() {
    const now = new Map(
      this.listDevices().map(device => {
        const { lastSeenAt: _, signalDbm: __, ...rest } = device;
        return [device.entityRef, rest as object];
      }),
    );
    const previous = this.known;
    this.known = now;
    const entityRefs = [...new Set([...previous.keys(), ...now.keys()])].filter(
      ref => !isDeepStrictEqual(previous.get(ref), now.get(ref)),
    );
    if (entityRefs.length) {
      this.warnOfUnknownOutlets();
      this.options.emit({ entityRefs });
    }
  }

  private warnOfUnknownOutlets() {
    for (const { source, host } of this.entries.values()) {
      const { entityRef, protected: outlets } = source;
      if (host.info && Array.isArray(outlets) && !this.warned.has(entityRef)) {
        if (hasUnknownOutlet(outlets, host.info)) {
          this.warned.add(entityRef);
          this.options.logger.warn(
            `All of ${entityRef} is protected, as it doesn't have each of the outlets to protect: ${outlets.join(
              ', ',
            )}`,
          );
        }
      }
    }
  }
}
