import { isDeepStrictEqual } from 'util';
import { LoggerService } from '@backstage/backend-plugin-api';
import { NotFoundError } from '@backstage/errors';
import {
  GoveeEvent,
  GoveeLight,
  GoveeState,
  GoveeStateChange,
} from '@beverts312/backstage-plugin-govee-common';
import { CloudApi } from './CloudApi';
import { CloudLight } from './CloudLight';
import { GoveeConfig } from './config';
import { stopped } from './errors';
import { DEFAULT_LIMITS, GoveeLimits } from './limits';
import { isControllable, isLight } from './mapping';
import { TokenBucket } from './TokenBucket';

const DAY_MS = 24 * 60 * 60_000;

const toList = (lights: Map<string, CloudLight>) =>
  [...lights.values()].map(({ light }) => light);

/**
 * The lights of one Govee account, through Govee's cloud. It only asks Govee
 * for something when someone asks for it here, and what is known is too old.
 */
export class GoveeCloud {
  private readonly abort = new AbortController();
  private readonly limits: GoveeLimits;
  private readonly logger: LoggerService;
  private readonly emit: (event: GoveeEvent) => void;
  private readonly api: CloudApi;
  private readonly accountBucket: TokenBucket;
  private readonly leftOut = new Set<string>();
  private lights?: Map<string, CloudLight>;
  private expiresAt = -Infinity;
  private loading?: Promise<Map<string, CloudLight>>;

  constructor(options: {
    config: GoveeConfig;
    logger: LoggerService;
    emit: (event: GoveeEvent) => void;
    limits?: Partial<GoveeLimits>;
  }) {
    this.limits = { ...DEFAULT_LIMITS, ...options.limits };
    this.logger = options.logger;
    this.emit = options.emit;
    const { signal } = this.abort;
    this.api = new CloudApi(options.config, this.limits, signal);
    this.accountBucket = new TokenBucket(this.limits.account, signal);
  }

  async listLights(): Promise<GoveeLight[]> {
    return toList(await this.getLights());
  }

  async getState(deviceId: string): Promise<GoveeState> {
    return (await this.find(deviceId)).getState();
  }

  async setState(
    deviceId: string,
    change: GoveeStateChange,
  ): Promise<GoveeState> {
    return (await this.find(deviceId)).setState(change);
  }

  stop() {
    this.abort.abort();
  }

  /** Uses an old list if it has the light, and gets a new one meanwhile. */
  private async find(deviceId: string): Promise<CloudLight> {
    const known = this.lights?.get(deviceId);
    const lights = this.getLights();
    if (known) {
      lights.catch(() => {});
      return known;
    }
    const light = (await lights).get(deviceId);
    if (!light) {
      throw new NotFoundError(`Govee has no light '${deviceId}'`);
    }
    return light;
  }

  private async getLights(): Promise<Map<string, CloudLight>> {
    if (this.abort.signal.aborted) {
      throw stopped();
    }
    if (this.lights && performance.now() < this.expiresAt) {
      return this.lights;
    }
    this.loading ??= this.load().finally(() => {
      this.loading = undefined;
    });
    return this.loading;
  }

  private async load(): Promise<Map<string, CloudLight>> {
    const devices = (await this.api.listDevices()).filter(isLight);
    const previous = this.lights;
    const before = previous && toList(previous);
    const lights = new Map<string, CloudLight>();
    for (const device of devices) {
      const id = device.device;
      if (!isControllable(device)) {
        if (!this.leftOut.has(id)) {
          this.leftOut.add(id);
          this.logger.info(
            `Left out the Govee light '${device.deviceName}' (${device.sku}): Govee's cloud can't control it`,
          );
        }
        continue;
      }
      const known = previous?.get(id);
      known?.update(device);
      lights.set(
        id,
        known ??
          new CloudLight(device, {
            api: this.api,
            bucket: new TokenBucket(this.limits.light, this.abort.signal),
            accountBucket: this.accountBucket,
            stateMs: () => this.stateMs(),
            onChange: () => this.emit({ type: 'state', deviceIds: [id] }),
          }),
      );
    }
    this.lights = lights;
    this.expiresAt = performance.now() + this.limits.lightsMs;
    if (before && !isDeepStrictEqual(before, toList(lights))) {
      this.emit({ type: 'lights' });
    }
    return lights;
  }

  /** With many lights, states are kept longer, to not use up the day. */
  private stateMs(): number {
    const count = this.lights?.size ?? 1;
    return Math.max(
      this.limits.stateMs,
      (count * DAY_MS) / this.limits.statesPerDay,
    );
  }
}
