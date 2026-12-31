import { setTimeout as setTimeoutAsync } from 'timers/promises';
import { isDeepStrictEqual } from 'util';
import { LoggerService } from '@backstage/backend-plugin-api';
import { NotFoundError, ServiceUnavailableError } from '@backstage/errors';
import {
  UbiquitiConsoleConfig,
  UbiquitiConsoleConnection,
} from '@beverts312/backstage-plugin-ubiquiti-node';
import { DeviceStore, isItem, Item } from './DeviceStore';
import { EventLog } from './EventLog';
import {
  ProtectConsoleStatus,
  ProtectDevice,
  ProtectEvent,
  ProtectSnapshot,
} from './types';

const BASE_PATH = '/proxy/protect/integration/v1';
/** The oldest version that says what a sensor can measure. */
const OLDEST_VERSION = [7, 2];
const CONNECT_WAIT_MS = 5_000;
const MIN_RETRY_MS = 1_000;
const MAX_RETRY_MS = 60_000;
const MAX_SNAPSHOT_BYTES = 20 * 1024 * 1024;
const JPEG_START = Buffer.from([0xff, 0xd8, 0xff]);

const messageOf = (error: unknown) =>
  (error as Error | undefined)?.message || String(error);

function isTooOld(version: string): boolean {
  const [major, minor = 0] = version.split('.').map(Number);
  return (
    major < OLDEST_VERSION[0] ||
    (major === OLDEST_VERSION[0] && minor < OLDEST_VERSION[1])
  );
}

/** Follows the Protect of one console, and keeps a copy of its devices. */
export class ProtectConsole {
  private readonly name: string;
  private readonly logger: LoggerService;
  private readonly emit: (event: ProtectEvent) => void;
  private readonly client: UbiquitiConsoleConnection;
  private readonly events = new EventLog(() => this.publishChanges());
  private readonly store: DeviceStore;
  private readonly abort = new AbortController();
  private readonly retryMs: number;

  private connection: ProtectConsoleStatus['connection'] = 'connecting';
  private error?: string;
  private version?: string;
  private isLoaded = false;
  private failures = 0;
  /** Called whenever `connection` changes. */
  private waiting: Array<() => void> = [];
  /** What listeners were last told about, by device ID. */
  private known = new Map<string, ProtectDevice>();
  /** When devices that aren't connected last were. */
  private readonly lastSeen = new Map<string, string>();

  constructor(options: {
    config: UbiquitiConsoleConfig;
    logger: LoggerService;
    emit: (event: ProtectEvent) => void;
    retryMs?: number;
  }) {
    this.name = options.config.name;
    this.logger = options.logger;
    this.emit = options.emit;
    this.retryMs = options.retryMs ?? MIN_RETRY_MS;
    this.client = new UbiquitiConsoleConnection(options.config);
    this.store = new DeviceStore(this.name, this.events);
  }

  start() {
    void this.run();
  }

  stop() {
    this.abort.abort();
    this.client.close();
    this.events.disconnect();
    this.setConnection('offline', 'the Protect service has stopped');
  }

  status(): ProtectConsoleStatus {
    return {
      name: this.name,
      connection: this.connection,
      ...(this.error && { error: this.error }),
      ...(this.version && { version: this.version }),
    };
  }

  async listDevices(): Promise<ProtectDevice[]> {
    if (!this.isLoaded) {
      await this.connectionChange(CONNECT_WAIT_MS);
    }
    if (!this.isLoaded) {
      throw this.offline();
    }
    const now = new Date().toISOString();
    return [...this.known.values()].map(device => {
      const observedAt = device.state.connected
        ? now
        : this.lastSeen.get(device.deviceId);
      return { ...device, ...(observedAt && { observedAt }) };
    });
  }

  async getSnapshot(id: string): Promise<ProtectSnapshot | undefined> {
    if (!this.isLoaded) {
      await this.connectionChange(CONNECT_WAIT_MS);
    }
    if (this.connection !== 'connected') {
      throw this.offline();
    }
    const camera = this.store.get(id);
    if (camera?.modelKey !== 'camera') {
      throw new NotFoundError(
        `The UniFi console '${this.name}' has no camera '${id}'`,
      );
    }
    const isFullHd =
      isItem(camera.featureFlags) &&
      camera.featureFlags.supportFullHdSnapshot === true;
    let image;
    try {
      image = await this.client.getBinary(
        `${BASE_PATH}/cameras/${encodeURIComponent(id)}/snapshot${
          isFullHd ? '?highQuality=true' : ''
        }`,
        { accept: 'image/jpeg', maxBytes: MAX_SNAPSHOT_BYTES },
      );
    } catch (error) {
      // What Protect 7.4 says for a third-party camera without snapshots.
      if ((error as { status?: number }).status === 500) {
        return undefined;
      }
      throw error;
    }
    const { contentType = '', data } = image;
    // By how every JPEG starts too, as an error page could say that it is one.
    if (
      !/^image\/jpeg\b/i.test(contentType) ||
      !data.subarray(0, JPEG_START.length).equals(JPEG_START)
    ) {
      throw this.client.unavailable('the snapshot was not a JPEG');
    }
    return { data, contentType: 'image/jpeg' };
  }

  private offline() {
    return new ServiceUnavailableError(
      `Protect on the UniFi console '${this.name}' is offline: ${
        this.error ?? 'still connecting'
      }`,
    );
  }

  /** Waits a little for a connection that is being made. */
  private async connectionChange(timeoutMs: number): Promise<void> {
    if (this.connection !== 'connecting') {
      return;
    }
    await new Promise<void>(resolve => {
      const timer = setTimeout(resolve, timeoutMs);
      this.waiting.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  private setConnection(
    connection: ProtectConsoleStatus['connection'],
    error?: string,
  ) {
    const wasConnected = this.connection === 'connected';
    this.connection = connection;
    this.error = error;
    this.publishChanges();
    this.waiting.splice(0).forEach(resolve => resolve());
    const connected = connection === 'connected';
    if (connected !== wasConnected) {
      this.emit({ type: 'connection', console: this.name, connected });
    }
  }

  private async run() {
    const { signal } = this.abort;
    while (!signal.aborted) {
      let connectedAt: number | undefined;
      try {
        await this.connect(() => {
          connectedAt = performance.now();
        });
      } catch (error) {
        if (signal.aborted) {
          return;
        }
        const message = messageOf(error);
        this.events.disconnect();
        if (connectedAt !== undefined) {
          // Often just a hiccup, so try again before calling it offline.
          this.logger.info(
            `Lost Protect on '${this.name}', reconnecting: ${message}`,
          );
          this.setConnection('connecting');
        } else {
          if (this.error !== message) {
            this.logger.warn(
              `Protect on '${this.name}' is offline: ${message}`,
            );
          }
          this.setConnection('offline', message);
        }
      }
      // A connection that keeps dropping at once also has to wait longer.
      this.failures =
        connectedAt !== undefined &&
        performance.now() - connectedAt > MAX_RETRY_MS
          ? 0
          : this.failures + 1;
      const delay = Math.min(
        MAX_RETRY_MS,
        this.retryMs * 2 ** Math.max(0, this.failures - 1),
      );
      // Some randomness, so several backends don't retry together.
      await setTimeoutAsync(delay * (0.5 + Math.random() / 2), undefined, {
        signal,
      }).catch(() => {});
    }
  }

  /** Reads everything, then follows changes. Throws when either WebSocket is lost. */
  private async connect(onConnected: () => void): Promise<never> {
    // Listen first, so nothing is missed between reading and listening.
    let early: Array<() => void> | undefined = [];
    let lose: (error: Error) => void;
    const lost = new Promise<never>((_, reject) => {
      lose = reject;
    });
    // It can be lost before anything waits for it.
    lost.catch(() => {});
    const onAbort = () => lose(new Error('stopped'));
    this.abort.signal.addEventListener('abort', onAbort, { once: true });

    const follow = (path: string, apply: (message: Item) => void) =>
      this.client.openWebSocket(`${BASE_PATH}/subscribe/${path}`, {
        onMessage: text => {
          const message = this.parse(text);
          if (!message) {
            return;
          }
          if (early) {
            early.push(() => apply(message));
          } else {
            apply(message);
            this.publishChanges();
          }
        },
        onClose: () => lose(new Error(`the connection for ${path} was lost`)),
      });

    const sockets = await Promise.allSettled([
      follow('devices', message => this.store.apply(message)),
      follow('events', message => {
        if (isItem(message.item)) this.events.apply(message.item);
      }),
    ]);
    try {
      for (const socket of sockets) {
        if (socket.status === 'rejected') {
          throw this.explain(socket.reason);
        }
      }
      await Promise.race([this.load(), lost]);
      early.forEach(apply => apply());
      early = undefined;
      this.isLoaded = true;
      onConnected();
      this.logger.info(
        `Connected to Protect ${this.version} on '${this.name}'`,
      );
      this.setConnection('connected');
      return await lost;
    } finally {
      this.abort.signal.removeEventListener('abort', onAbort);
      sockets.forEach(socket => {
        if (socket.status === 'fulfilled') socket.value.close();
      });
    }
  }

  private async load() {
    const get = (path: string) =>
      this.client.getJson<Item | Item[]>(`${BASE_PATH}${path}`);
    const list = async (path: string) => {
      const items = await get(path);
      if (!Array.isArray(items) || !items.every(isItem)) {
        throw this.client.unavailable(`it gave no list of ${path.slice(1)}`);
      }
      return items;
    };
    try {
      const [info, recorder, ...lists] = await Promise.all([
        get('/meta/info'),
        // Not a list, whatever its name says.
        get('/nvrs'),
        list('/sensors'),
        list('/cameras'),
        list('/lights'),
      ]);
      this.checkVersion(info);
      this.store.load([recorder, ...lists].flat());
    } catch (error) {
      throw this.explain(error);
    }
  }

  private checkVersion(info: Item | Item[]) {
    const version = isItem(info) ? info.applicationVersion : undefined;
    if (typeof version !== 'string') {
      throw this.client.unavailable('it did not say its version of Protect');
    }
    if (version !== this.version && isTooOld(version)) {
      this.logger.error(
        `The UniFi console '${
          this.name
        }' has Protect ${version}, which is too old. Update it to ${OLDEST_VERSION.join(
          '.',
        )} or later.`,
      );
    }
    this.version = version;
  }

  private explain(error: unknown): unknown {
    return (error as Error).name === 'NotFoundError'
      ? this.client.unavailable('it has no UniFi Protect API')
      : error;
  }

  private parse(text: string): Item | undefined {
    try {
      const message = JSON.parse(text);
      if (isItem(message)) {
        return message;
      }
    } catch {
      // logged below, without the message, as it says what happens at home
    }
    this.logger.debug(`Ignored a message of Protect on '${this.name}'`);
    return undefined;
  }

  /** Tells listeners what is different since the last time. */
  private publishChanges() {
    const isConnected = this.connection === 'connected';
    const previous = this.known;
    this.known = new Map(
      this.store.list(isConnected).map(device => {
        // Events are missed, so there may be motion.
        if (!isConnected && device.type === 'camera') {
          delete device.state.motion;
        }
        return [device.deviceId, device];
      }),
    );
    if (!this.isLoaded) {
      return;
    }
    const now = new Date().toISOString();
    const deviceIds: string[] = [];
    let isListChanged = previous.size !== this.known.size;
    this.known.forEach((device, id) => {
      const { state, ...description } = device;
      const before = previous.get(id);
      const { state: stateBefore, ...descriptionBefore } = before ?? {};
      if (stateBefore?.connected && !state.connected) {
        this.lastSeen.set(id, now);
      }
      if (!isDeepStrictEqual(description, descriptionBefore)) {
        isListChanged = true;
      }
      if (!isDeepStrictEqual(state, stateBefore)) {
        deviceIds.push(id);
      }
    });
    if (isListChanged) {
      this.emit({ type: 'devices', console: this.name });
    }
    if (deviceIds.length) {
      this.emit({ type: 'state', console: this.name, deviceIds });
    }
  }
}
