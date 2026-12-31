import { setTimeout as setTimeoutAsync } from 'timers/promises';
import { isDeepStrictEqual } from 'util';
import { LoggerService } from '@backstage/backend-plugin-api';
import {
  InputError,
  NotFoundError,
  ServiceUnavailableError,
} from '@backstage/errors';
import { normalizeLightStateChange } from '@beverts312/backstage-plugin-smart-home-common';
import { BridgeStore, Controls } from './BridgeStore';
import { ClipEvent, ClipLight, ClipLightUpdate } from './clip';
import { ClipClient } from './ClipClient';
import { hexToXy, kelvinToMirek } from './color';
import { CommandQueue, TooManyRequestsError } from './CommandQueue';
import { HueBridgeConfig } from './config';
import { HueCommandError } from './errors';
import {
  HueBridgeStatus,
  HueEvent,
  HueResource,
  HueState,
  HueStateChange,
} from './types';

const CONNECT_WAIT_MS = 5_000;
const MIN_RETRY_MS = 1_000;
const MAX_RETRY_MS = 60_000;

const messageOf = (error: unknown) =>
  (error as Error | undefined)?.message || String(error);

/** The commands for one light, as close as it can get to the change. */
export function toClipUpdate(
  { on, brightness, color, temperature }: HueStateChange,
  light: ClipLight,
): ClipLightUpdate {
  const schema = light.color_temperature?.mirek_schema;
  return {
    ...(on !== undefined ? { on: { on } } : {}),
    ...(brightness !== undefined ? { dimming: { brightness } } : {}),
    ...(color !== undefined
      ? { color: { xy: hexToXy(color, light.color?.gamut) } }
      : {}),
    ...(temperature !== undefined
      ? {
          color_temperature: {
            mirek: Math.min(
              schema?.mirek_maximum ?? 500,
              Math.max(
                schema?.mirek_minimum ?? 153,
                kelvinToMirek(temperature),
              ),
            ),
          },
        }
      : {}),
  };
}

/** Keeps a connection to one bridge, and a copy of what is on it. */
export class HueBridge {
  private readonly config: HueBridgeConfig;
  private readonly logger: LoggerService;
  private readonly emit: (event: HueEvent) => void;
  private readonly client: ClipClient;
  private readonly store: BridgeStore;
  private readonly queue = new CommandQueue();
  private readonly abort = new AbortController();

  private connection: HueBridgeStatus['connection'] = 'connecting';
  private error?: string;
  private retryMs = MIN_RETRY_MS;
  /** Called whenever `connection` changes. */
  private waiting: Array<() => void> = [];
  /** What listeners were last told about. */
  private known = {
    resources: [] as HueResource[],
    states: new Map<string, HueState>(),
  };

  constructor(options: {
    config: HueBridgeConfig;
    logger: LoggerService;
    emit: (event: HueEvent) => void;
  }) {
    this.config = options.config;
    this.logger = options.logger;
    this.emit = options.emit;
    this.client = new ClipClient(options.config);
    this.store = new BridgeStore(options.config.name);
  }

  start() {
    void this.run();
  }

  stop() {
    this.abort.abort();
    this.queue.stop();
    this.client.close();
    this.setConnection('offline', 'the Hue service has stopped');
  }

  status(): HueBridgeStatus {
    return {
      name: this.config.name,
      bridgeId: this.config.bridgeId,
      connection: this.connection,
      ...(this.error ? { error: this.error } : {}),
    };
  }

  async listResources(): Promise<HueResource[]> {
    await this.ready();
    return this.store.listResources();
  }

  async getState(id: string): Promise<HueState> {
    await this.ready();
    this.controls(id);
    return this.store.getState(id)!;
  }

  async isReachable(id: string): Promise<boolean> {
    await this.ready();
    if (!this.store.getResource(id)) {
      throw new NotFoundError(
        `Hue bridge '${this.config.name}' has nothing with the ID '${id}'`,
      );
    }
    return this.store.isReachable(id);
  }

  async setState(id: string, input: HueStateChange): Promise<HueState> {
    const change = normalizeLightStateChange(input);
    await this.ready();
    const { services, group, capabilities } = this.controls(id);
    const { name } = this.store.getResource(id)!;
    if (!services.length) {
      throw new InputError(`Hue ${name} has no lights`);
    }
    for (const key of ['brightness', 'color', 'temperature'] as const) {
      if (change[key] !== undefined && !capabilities[key]) {
        throw new InputError(`Hue ${name} does not support ${key}`);
      }
    }
    await Promise.all(
      services.map(service =>
        this.queue.push({
          key: service.id,
          group,
          change,
          send: merged => this.send(service, merged),
        }),
      ),
    );
    return this.getState(id);
  }

  private async send(service: ClipLight, change: HueStateChange) {
    const update = toClipUpdate(change, service);
    // One light of a device may support less than another.
    if (service.type === 'light') {
      if (!service.dimming) delete update.dimming;
      if (!service.color) delete update.color;
      if (!service.color_temperature) delete update.color_temperature;
    }
    let response;
    try {
      response = await this.client.update(service.type, service.id, update);
    } catch (error) {
      throw new ServiceUnavailableError(
        `Could not reach Hue bridge '${this.config.name}': ${messageOf(error)}`,
      );
    }
    if (response.status === 429) {
      throw new TooManyRequestsError(
        `Hue bridge '${this.config.name}' has too many requests`,
      );
    }
    if (response.errors.length) {
      throw new HueCommandError(
        `Hue bridge '${this.config.name}': ${response.errors.join('; ')}`,
      );
    }
    // The bridge's event can take a second, so show the change already.
    const patch: ClipEvent['data'][number] = {
      id: service.id,
      on: update.on,
      ...(update.dimming ? { dimming: update.dimming } : {}),
      ...(service.type === 'light' && update.color
        ? {
            color: update.color,
            ...(service.color_temperature
              ? { color_temperature: { mirek: null, mirek_valid: false } }
              : {}),
          }
        : {}),
      ...(service.type === 'light' && update.color_temperature
        ? {
            color_temperature: {
              ...update.color_temperature,
              mirek_valid: true,
            },
          }
        : {}),
    };
    this.store.apply([{ type: 'update', data: [patch] }]);
    this.publishChanges();
  }

  private controls(id: string): Controls {
    const controls = this.store.getControls(id);
    if (!controls) {
      const resource = this.store.getResource(id);
      if (resource) {
        throw new InputError(`Hue ${resource.name} is not a light`);
      }
      throw new NotFoundError(
        `Hue bridge '${this.config.name}' has no light, room or zone '${id}'`,
      );
    }
    return controls;
  }

  /** Waits a little for a connection that is being made. */
  private async ready() {
    const deadline = performance.now() + CONNECT_WAIT_MS;
    while (this.connection === 'connecting') {
      const left = deadline - performance.now();
      if (left <= 0) {
        break;
      }
      await this.connectionChange(left);
    }
    if (this.connection !== 'connected') {
      throw new ServiceUnavailableError(
        `Hue bridge '${this.config.name}' is offline: ${
          this.error ?? 'still connecting'
        }`,
      );
    }
  }

  private connectionChange(timeoutMs: number): Promise<void> {
    return new Promise(resolve => {
      const timer = setTimeout(resolve, timeoutMs);
      this.waiting.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  private setConnection(
    connection: HueBridgeStatus['connection'],
    error?: string,
  ) {
    const wasConnected = this.connection === 'connected';
    this.connection = connection;
    this.error = error;
    this.waiting.splice(0).forEach(resolve => resolve());
    const connected = connection === 'connected';
    if (connected !== wasConnected) {
      this.emit({ type: 'connection', bridge: this.config.name, connected });
    }
  }

  private async run() {
    const { signal } = this.abort;
    while (!signal.aborted) {
      try {
        await this.connect();
      } catch (error) {
        if (signal.aborted) {
          return;
        }
        const message = messageOf(error);
        if (this.connection === 'connected') {
          // Often just a hiccup, so try again before calling it offline.
          this.logger.info(
            `Lost Hue bridge '${this.config.name}', reconnecting: ${message}`,
          );
          this.setConnection('connecting');
        } else {
          if (this.error !== message) {
            this.logger.warn(
              `Hue bridge '${this.config.name}' is offline: ${message}`,
            );
          }
          this.setConnection('offline', message);
        }
      }
      // Some randomness, so several backends don't retry together.
      await this.sleep(this.retryMs * (0.5 + Math.random() / 2));
      this.retryMs = Math.min(MAX_RETRY_MS, this.retryMs * 2);
    }
  }

  /** Reads everything, then follows events until the stream ends. */
  private async connect() {
    // Listen first, so nothing is missed between reading and listening.
    let early: ClipEvent[] | undefined = [];
    const stream = await this.client.openEvents(events => {
      if (early) {
        early.push(...events);
      } else {
        this.store.apply(events);
        this.publishChanges();
      }
    });
    const close = () => stream.close();
    this.abort.signal.addEventListener('abort', close, { once: true });
    try {
      this.abort.signal.throwIfAborted();
      const { errors, data } = await this.client.getAll();
      if (errors.length) {
        throw new Error(errors.join('; '));
      }
      this.store.load(data);
      this.store.apply(early);
      early = undefined;
      this.retryMs = MIN_RETRY_MS;
      this.setConnection('connected');
      this.logger.info(`Connected to Hue bridge '${this.config.name}'`);
      this.publishChanges();
      await stream.done;
    } finally {
      this.abort.signal.removeEventListener('abort', close);
      stream.close();
    }
  }

  /** Tells listeners what is different since the last time. */
  private publishChanges() {
    const bridge = this.config.name;
    const resources = this.store.listResources();
    const states = this.store.listStates();
    const previous = this.known;
    this.known = { resources, states };
    if (!isDeepStrictEqual(resources, previous.resources)) {
      this.emit({ type: 'resources', bridge });
    }
    const resourceIds = [...states.keys()].filter(
      id => !isDeepStrictEqual(states.get(id), previous.states.get(id)),
    );
    if (resourceIds.length) {
      this.emit({ type: 'state', bridge, resourceIds });
    }
  }

  private sleep(ms: number): Promise<void> {
    // Rejects when aborted, which is just another reason to wake up.
    return setTimeoutAsync(ms, undefined, { signal: this.abort.signal }).catch(
      () => {},
    );
  }
}
