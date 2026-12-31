import http, { IncomingMessage, ServerResponse } from 'http';
import https from 'https';
import { AddressInfo } from 'net';
import { Duplex } from 'stream';
import { WebSocket, WebSocketServer } from 'ws';
import { FAKE_PROTECT, fakeDevices } from './fixtures';
import { SNAPSHOT } from './snapshot';

/** A device, as the API lists it. @public */
export interface FakeProtectDevice {
  id: string;
  /** `nvr`, `sensor`, `camera` or `light`. */
  modelKey: string;
  name: string;
  /** `CONNECTED`, `CONNECTING` or `DISCONNECTED`. A recorder has none. */
  state?: string;
  [field: string]: unknown;
}

/** Options for a {@link FakeProtectConsole}. @public */
export interface FakeProtectConsoleOptions {
  /** The version of Protect it says it has. */
  version?: string;
  /**
   * Answers what isn't for Protect, such as the `handler` of a `FakeUnifiConsole`, so that
   * both are one console, as on a real one.
   */
  beside?: (request: IncomingMessage, response: ServerResponse) => void;
  /**
   * Makes readings and motion change this often, so that there is something to see, until
   * `close`. Doors and leaks stay as they are, and so does a device that was changed by hand.
   */
  driftEveryMs?: number;
}

/** A fake console that is listening. @public */
export interface RunningFakeProtectConsole {
  url: string;
  close(): Promise<void>;
}

const BASE_PATH = '/proxy/protect/integration/v1';
const SOCKET_PATH = new RegExp(`${BASE_PATH}/subscribe/(devices|events)$`);
const LISTS: Record<string, string> = {
  '/sensors': 'sensor',
  '/cameras': 'camera',
  '/lights': 'light',
};
/** How far each reading drifts, to either side. */
const DRIFT = { temperature: 1.5, humidity: 4, light: 60 };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toStats = (values: Record<string, number | undefined>) =>
  Object.fromEntries(
    Object.entries(values).map(([measure, value]) => [
      measure,
      { value, status: 'neutral' },
    ]),
  );

const pathOf = ({ url = '/' }: IncomingMessage) =>
  new URL(url, 'http://localhost').pathname;

/**
 * Behaves like a UniFi console for the part of the Protect API that is used here: its
 * version, devices, both WebSockets and snapshots. What is on it is in
 * {@link FAKE_PROTECT}. Each instance has its own devices, so tests can run in parallel.
 *
 * Use `listen` for a server of its own, or mount `handler` and `handleUpgrade` in another one.
 *
 * There is no config for it, so that only code that asks for it can use it. Never do that in
 * a real backend.
 *
 * @public
 */
export class FakeProtectConsole {
  /** The paths of `subscribe`, for a server that has to register each one. */
  static readonly socketPaths = ['devices', 'events'].map(
    name => `${BASE_PATH}/subscribe/${name}`,
  );

  /** The paths asked for, without the API's base path, oldest first. */
  readonly requests: string[] = [];

  private devices = new Map(
    fakeDevices().map(device => [device.id, device] as const),
  );
  private readonly version: string;
  private readonly beside: FakeProtectConsoleOptions['beside'];
  private readonly server = new WebSocketServer({ noServer: true });
  private readonly sockets = new Map<WebSocket, string>();
  /** The events that go on now, by what they are about. */
  private readonly ongoing = new Map<string, Record<string, unknown>>();
  private readonly withoutSnapshots = new Set<string>();
  /** Devices that were changed by hand. */
  private readonly still = new Set<string>();
  private readonly timer?: NodeJS.Timeout;
  private isOnline = true;
  private events = 0;
  private steps = 0;

  constructor(options: FakeProtectConsoleOptions = {}) {
    this.version = options.version ?? '7.4.119';
    this.beside = options.beside;
    if (options.driftEveryMs) {
      this.timer = setInterval(() => this.drift(), options.driftEveryMs);
      this.timer.unref();
    }
  }

  /** Handles a request; paths are relative to where it is mounted. */
  readonly handler = (request: IncomingMessage, response: ServerResponse) => {
    if (!this.isOnline) {
      request.socket.destroy();
      return;
    }
    const send = (status: number, body: object | Buffer) => {
      const isImage = Buffer.isBuffer(body);
      response.writeHead(status, {
        'content-type': isImage ? 'image/jpeg' : 'application/json',
      });
      response.end(isImage ? body : JSON.stringify(body));
    };
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith(`${BASE_PATH}/`)) {
      if (this.beside) {
        this.beside(request, response);
      } else {
        send(404, { error: 'Not found', name: 'NOT_FOUND' });
      }
      return;
    }
    const path = url.pathname.slice(BASE_PATH.length);
    this.requests.push(path);
    if (request.headers['x-api-key'] !== FAKE_PROTECT.apiKey) {
      send(401, { error: 'Unauthorized', name: 'UNAUTHORIZED' });
    } else if (request.method !== 'GET') {
      send(405, { error: 'This fake can only be read', name: 'NOT_ALLOWED' });
    } else if (path === '/meta/info') {
      send(200, { applicationVersion: this.version });
    } else if (path === '/nvrs') {
      // Not a list, whatever its name says.
      send(200, this.list('nvr')[0]);
    } else if (Object.hasOwn(LISTS, path)) {
      send(200, this.list(LISTS[path]));
    } else {
      const [, id] = path.match(/^\/cameras\/([^/]+)\/snapshot$/) ?? [];
      const camera = this.list('camera').find(device => device.id === id);
      if (!camera) {
        send(404, { error: 'Not found', name: 'NOT_FOUND' });
      } else if (
        camera.state !== 'CONNECTED' ||
        this.withoutSnapshots.has(id)
      ) {
        send(500, { error: 'Unexpected error', name: 'UNKNOWN_ERROR' });
      } else {
        send(200, SNAPSHOT);
      }
    }
  };

  /** Handles the upgrade to a WebSocket. The path may be the full one. */
  readonly handleUpgrade = (
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ) => {
    // Without this, a client that resets the connection would stop the process.
    socket.on('error', () => {});
    const [, name] = pathOf(request).match(SOCKET_PATH) ?? [];
    if (!this.isOnline) {
      socket.destroy();
      return;
    }
    const isAllowed = request.headers['x-api-key'] === FAKE_PROTECT.apiKey;
    if (!name || !isAllowed) {
      const status = isAllowed ? 404 : 401;
      socket.end(
        `HTTP/1.1 ${status} ${http.STATUS_CODES[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
      );
      return;
    }
    this.server.handleUpgrade(request, socket, head, ws => {
      this.sockets.set(ws, name);
      ws.on('error', () => {});
      ws.on('close', () => this.sockets.delete(ws));
    });
  };

  /** Listens on a free port of this machine, with TLS if given a key. */
  async listen(tls?: {
    key: string;
    cert: string;
  }): Promise<RunningFakeProtectConsole> {
    const server = tls
      ? https.createServer(tls, this.handler)
      : http.createServer(this.handler);
    server.on('upgrade', this.handleUpgrade);
    await new Promise<void>(resolve => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const { port } = server.address() as AddressInfo;
    return {
      url: `${tls ? 'https' : 'http'}://127.0.0.1:${port}`,
      close: async () => {
        this.close();
        await new Promise(resolve => {
          server.close(resolve);
          server.closeAllConnections();
        });
      },
    };
  }

  /** Ends the connections, and no longer changes by itself. */
  close() {
    clearInterval(this.timer);
    this.dropConnections();
  }

  /** Opens or closes the door or window of a sensor. */
  setOpen(sensorId: string, isOpened: boolean) {
    this.find(sensorId, 'sensor');
    this.update(sensorId, { isOpened, openStatusChangedAt: Date.now() });
  }

  /**
   * Starts or ends motion at a sensor, camera or floodlight. For a camera, it is only in an
   * event, of the type `motion` unless given another, such as `smartDetectZone`.
   */
  setMotion(deviceId: string, isDetected: boolean, type = 'motion') {
    this.still.add(deviceId);
    this.changeMotion(deviceId, isDetected, type);
  }

  /** Starts a leak, or ends it. That it then clears the time of the leak is a guess. */
  setLeak(sensorId: string, isLeaking: boolean) {
    this.find(sensorId, 'sensor');
    this.sendEvent('sensorWaterLeak', sensorId, isLeaking, {
      metadata: { sensorMountType: { text: 'leak' } },
    });
    this.update(sensorId, { leakDetectedAt: isLeaking ? Date.now() : null });
  }

  /** Sets what a sensor measures. */
  setStats(
    sensorId: string,
    stats: { temperature?: number; humidity?: number; light?: number },
  ) {
    this.find(sensorId, 'sensor');
    this.update(sensorId, { stats: toStats(stats) });
  }

  /** Makes the console answer a snapshot with an error, as for some other vendors. */
  disableSnapshots(cameraId: string) {
    this.find(cameraId, 'camera');
    this.withoutSnapshots.add(cameraId);
  }

  /** Changes fields of a device, such as `name` or `state`, and tells about them. */
  update(deviceId: string, change: Partial<Omit<FakeProtectDevice, 'id'>>) {
    this.still.add(deviceId);
    this.change(deviceId, change);
  }

  /** Adds a device, as when an admin adopts it in Protect. */
  add(device: FakeProtectDevice) {
    this.devices.set(device.id, device);
    this.send('devices', { type: 'add', item: device });
  }

  /** Removes a device, as when an admin forgets it in Protect. */
  remove(deviceId: string) {
    const { modelKey } = this.find(deviceId);
    this.devices.delete(deviceId);
    this.send('devices', { type: 'remove', item: { id: deviceId, modelKey } });
  }

  /** Drops the WebSockets, or only those for one path. They can connect again. */
  dropConnections(name?: 'devices' | 'events') {
    this.sockets.forEach((path, ws) => {
      if (!name || path === name) ws.terminate();
    });
  }

  /** Takes the whole console offline, with what is beside it, or back online. */
  setOnline(isOnline: boolean) {
    this.isOnline = isOnline;
    if (!isOnline) {
      this.dropConnections();
    }
  }

  /** Does one step of drifting, as `driftEveryMs` does by itself. */
  drift() {
    this.steps++;
    const originals = new Map(fakeDevices().map(device => [device.id, device]));
    [...this.devices.values()].forEach((device, i) => {
      const { id, modelKey, state } = device;
      const original = originals.get(id);
      if (!original || state !== 'CONNECTED' || this.still.has(id)) {
        return;
      }
      if (modelKey === 'sensor') {
        const stats = original.stats as Record<
          string,
          { value: number | null }
        >;
        const next = Object.fromEntries(
          Object.entries(DRIFT).flatMap(([measure, size]) => {
            const { value } = stats[measure];
            const offset = size * Math.sin(this.steps / 5 + i);
            return value === null
              ? []
              : [[measure, Math.round((value + offset) * 10) / 10]];
          }),
        );
        if (Object.keys(next).length) {
          this.change(id, { stats: toStats(next) });
        }
      }
      const canDetectMotion =
        modelKey !== 'sensor' ||
        Object.hasOwn(device.featureFlags as object, 'motion');
      if (canDetectMotion) {
        this.changeMotion(id, (this.steps + 2 * i) % 6 < 2, 'motion');
      }
    });
  }

  private changeMotion(id: string, isDetected: boolean, type: string) {
    const { modelKey, isMotionDetected, isPirMotionDetected } = this.find(id);
    const isChanged = (before: unknown) => isDetected || before === true;
    if (modelKey === 'camera') {
      this.sendEvent(type, id, isDetected);
    } else if (modelKey === 'light') {
      if (isChanged(isPirMotionDetected)) {
        this.change(id, {
          isPirMotionDetected: isDetected,
          isLightOn: isDetected,
          lastMotion: Date.now(),
        });
      }
    } else if (modelKey === 'sensor') {
      if (isChanged(isMotionDetected)) {
        this.change(id, {
          isMotionDetected: isDetected,
          motionDetectedAt: Date.now(),
        });
      }
    } else {
      throw new Error(`The fake Protect device '${id}' can't detect motion`);
    }
  }

  /** Starts an event, or ends the one that goes on. Otherwise it does nothing. */
  private sendEvent(
    type: string,
    device: string,
    isActive: boolean,
    more: object = {},
  ) {
    const key = `${type === 'sensorWaterLeak' ? 'leak' : 'motion'}:${device}`;
    const ongoing = this.ongoing.get(key);
    if (isActive && !ongoing) {
      this.events++;
      const item = {
        id: `e${this.events}`.padStart(24, '0'),
        modelKey: 'event',
        type,
        start: Date.now(),
        device,
        ...more,
      };
      this.ongoing.set(key, item);
      this.send('events', { type: 'add', item });
    } else if (!isActive && ongoing) {
      this.ongoing.delete(key);
      this.send('events', {
        type: 'update',
        item: { ...ongoing, end: Date.now() },
      });
    }
  }

  private change(id: string, change: Record<string, unknown>) {
    const device = this.find(id);
    for (const [key, value] of Object.entries(change)) {
      const known = device[key];
      device[key] =
        isObject(value) && isObject(known) ? { ...known, ...value } : value;
    }
    this.send('devices', {
      type: 'update',
      item: { ...change, id, modelKey: device.modelKey },
    });
  }

  private send(path: string, message: object) {
    this.sockets.forEach((name, ws) => {
      if (name === path) ws.send(JSON.stringify(message));
    });
  }

  private list(modelKey: string) {
    return [...this.devices.values()].filter(
      device => device.modelKey === modelKey,
    );
  }

  private find(id: string, modelKey?: string): FakeProtectDevice {
    const device = this.devices.get(id);
    if (!device || (modelKey && device.modelKey !== modelKey)) {
      throw new Error(
        `The fake Protect console has no ${modelKey ?? 'device'} '${id}'`,
      );
    }
    return device;
  }
}
