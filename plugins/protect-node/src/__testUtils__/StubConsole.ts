import http from 'http';
import { AddressInfo, Socket } from 'net';
import { WebSocketServer } from 'ws';

export const API_KEY = 'very-secret-key';
const BASE = '/proxy/protect/integration/v1';

export const RECORDER = {
  id: 'nvr1',
  modelKey: 'nvr',
  name: 'Home',
  type: 'UDR7',
  mac: '00005E005301',
};
export const CAMERA = {
  id: 'cam1',
  modelKey: 'camera',
  state: 'CONNECTED',
  name: 'Yard',
  type: 'G5 Bullet',
  mac: '00005E005321',
  featureFlags: { supportFullHdSnapshot: false },
};
export const LIGHT = {
  id: 'light1',
  modelKey: 'light',
  state: 'CONNECTED',
  name: 'Garage light',
  type: 'UP FloodLight',
  mac: '00005E005331',
  isLightOn: false,
  isPirMotionDetected: false,
  lastMotion: null,
  camera: 'cam1',
};
const one = { channelCount: 1 };
export const SENSOR = {
  id: 'sensor1',
  modelKey: 'sensor',
  state: 'CONNECTED',
  name: 'Front door',
  type: 'UP Sense',
  mac: '00005E005341',
  mountType: 'door',
  batteryStatus: { percentage: 80, isLow: false },
  featureFlags: {
    temperature: one,
    humidity: one,
    light: one,
    motion: one,
    open: one,
    waterLeak: one,
    smoke: one,
  },
  stats: {
    temperature: { value: 20.5, status: 'neutral' },
    humidity: { value: 40, status: 'neutral' },
    light: { value: 0, status: 'low' },
  },
  temperatureSettings: { isEnabled: true },
  humiditySettings: { isEnabled: true },
  lightSettings: { isEnabled: true },
  motionSettings: { isEnabled: true },
  leakSettings: { isInternalEnabled: true, isExternalEnabled: false },
  isOpened: false,
  openStatusChangedAt: 1_700_000_000_000,
  isMotionDetected: false,
  motionDetectedAt: null,
  leakDetectedAt: null,
  externalLeakDetectedAt: null,
  tamperingDetectedAt: null,
};

/** Just enough of a console to test with: what it has is up to the test. */
export const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);

export class StubConsole {
  readonly requests: string[] = [];
  version = '7.4.119';
  recorder: object = RECORDER;
  sensors: object[] = [SENSOR];
  cameras: object[] = [CAMERA];
  lights: object[] = [LIGHT];
  snapshot: { status: number; type?: string; body?: Buffer } = {
    status: 200,
    type: 'image/jpeg',
    body: JPEG,
  };
  /** Called before the lists are answered. */
  beforeLists?: () => Promise<unknown> | void;

  private readonly sockets = new WebSocketServer({ noServer: true });
  private readonly paths = new Map<object, string>();
  private readonly connections = new Set<Socket>();
  private server?: http.Server;
  private port = 0;

  get url() {
    return `http://127.0.0.1:${this.port}`;
  }

  /** Again on the same port, if it was started before. */
  async start() {
    const server = http.createServer(async (request, response) => {
      const url = new URL(request.url!, 'http://localhost');
      const path = url.pathname.replace(BASE, '');
      this.requests.push(`${path}${url.search}`);
      const send = (status: number, body: unknown, type?: string) => {
        response.writeHead(status, { 'content-type': type ?? '' });
        response.end(type ? body : JSON.stringify(body));
      };
      if (request.headers['x-api-key'] !== API_KEY) {
        send(401, {});
      } else if (path.endsWith('/snapshot')) {
        send(this.snapshot.status, this.snapshot.body, this.snapshot.type);
      } else if (path === '/meta/info') {
        send(200, { applicationVersion: this.version });
      } else {
        const body = {
          '/nvrs': this.recorder,
          '/sensors': this.sensors,
          '/cameras': this.cameras,
          '/lights': this.lights,
        }[path];
        await this.beforeLists?.();
        send(body ? 200 : 404, body ?? {});
      }
    });
    server.on('connection', socket => {
      this.connections.add(socket);
      socket.on('close', () => this.connections.delete(socket));
    });
    server.on('upgrade', (request, socket, head) =>
      this.sockets.handleUpgrade(request, socket, head, ws => {
        this.paths.set(ws, request.url!.replace(`${BASE}/subscribe/`, ''));
      }),
    );
    await new Promise<void>(done => {
      server.listen(this.port, '127.0.0.1', done);
    });
    this.port = (server.address() as AddressInfo).port;
    this.server = server;
  }

  async stop() {
    const { server } = this;
    this.server = undefined;
    if (server) {
      const closed = new Promise(done => server.close(done));
      this.connections.forEach(socket => socket.destroy());
      await closed;
    }
  }

  send(path: 'devices' | 'events', message: unknown) {
    this.sockets.clients.forEach(ws => {
      if (this.paths.get(ws) === path) {
        ws.send(
          typeof message === 'string' ? message : JSON.stringify(message),
        );
      }
    });
  }

  update(item: object) {
    this.send('devices', { type: 'update', item });
  }

  event(item: object, type = 'add') {
    this.send('events', { type, item: { modelKey: 'event', ...item } });
  }

  drop(path: 'devices' | 'events') {
    this.sockets.clients.forEach(ws => {
      if (this.paths.get(ws) === path) ws.terminate();
    });
  }
}
