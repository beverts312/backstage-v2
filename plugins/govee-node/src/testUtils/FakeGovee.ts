import http, { IncomingMessage, ServerResponse } from 'http';
import { AddressInfo } from 'net';
import { FAKE_GOVEE, FakeDevice, fakeDevices } from './fixtures';
import { listenLocal } from './localLight';

/** Options for a {@link FakeGovee}. @public */
export interface FakeGoveeOptions {
  /** Refuse requests that come faster than Govee allows. */
  rateLimit?: boolean;
  /**
   * How long the cloud gives the old state after a change. The real one takes
   * a second or two.
   */
  stateDelayMs?: number;
}

/** A fake cloud API that is listening. @public */
export interface RunningFakeGovee {
  /** For `govee.apiUrl`. */
  url: string;
  close(): Promise<void>;
}

/** The ports of a fake light. Those left out are free ones. @public */
export interface FakeLocalLightOptions {
  /** Where the light sends its answers. Always 4002 for a real one. */
  replyPort: number;
  /** For finding lights. 4001 for a real one. */
  scanPort?: number;
  /** For everything else. 4003 for a real one. */
  commandPort?: number;
}

/** A light that is listening for local control. @public */
export interface RunningFakeLocalLight {
  host: string;
  scanPort: number;
  commandPort: number;
  close(): Promise<void>;
}

/** What a light can be changed to, with Govee's names. @public */
export interface FakeGoveeValues {
  powerSwitch?: 0 | 1;
  brightness?: number;
  colorRgb?: number;
  colorTemperatureK?: number;
}

/** A request to the fake cloud. */
export interface FakeRequest {
  method: string;
  /** Without `/router/api/v1`. */
  path: string;
  apiKey?: string;
  body?: any;
}
export interface FakeAnswer {
  status?: number;
  headers?: Record<string, string>;
  /** Text is sent as it is, and anything else as JSON. */
  body?: unknown;
}

/** Of Govee's reference: how many a second, and how many at once. */
const LIMITS = {
  devices: { perSecond: 0.5, burst: 30 },
  account: { perSecond: 12, burst: 80 },
  light: { perSecond: 2, burst: 6 },
  state: { perSecond: 0.5, burst: 30 },
};

const error = (code: number, msg: string): FakeAnswer => ({
  body: { code, msg },
});
const TOO_MANY: FakeAnswer = {
  status: 429,
  body: { code: 429, msg: 'too many request ,request limits' },
};

/**
 * Behaves like Govee for the part that the Govee plugins use: the cloud API's
 * devices, state and control, and local control of one light. Its lights are
 * in {@link FAKE_GOVEE}.
 *
 * Use `listen` for a server of its own, or mount `handler` in another one.
 *
 * @public
 */
export class FakeGovee {
  /** The commands received through the cloud, oldest first. */
  readonly commands: Array<{
    deviceId: string;
    instance: string;
    value: number;
  }> = [];

  protected readonly devices = new Map<string, FakeDevice>(
    fakeDevices().map(d => [d.device.device, d]),
  );
  private readonly rateLimit: boolean;
  private readonly stateDelayMs: number;
  private readonly buckets = new Map<string, { tokens: number; at: number }>();
  /** What the cloud still says of lights that just changed. */
  private readonly old = new Map<
    string,
    { values: Record<string, number>; until: number }
  >();
  private refusals = { count: 0, retryAfterSeconds: undefined as unknown };

  constructor(options: FakeGoveeOptions = {}) {
    this.rateLimit = options.rateLimit ?? true;
    this.stateDelayMs = options.stateDelayMs ?? 1500;
  }

  /** Handles a cloud request; paths are relative to where it is mounted. */
  readonly handler = (request: IncomingMessage, response: ServerResponse) => {
    this.handle(request)
      .catch(e => error(400, String(e)))
      .then(({ status = 200, headers, body = '' }) => {
        response.writeHead(status, {
          'content-type': 'application/json',
          ...headers,
        });
        response.end(typeof body === 'string' ? body : JSON.stringify(body));
      });
  };

  /** Serves the cloud API on a free port of this machine. */
  async listen(): Promise<RunningFakeGovee> {
    const server = http.createServer(this.handler);
    await new Promise<void>(resolve => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const { port } = server.address() as AddressInfo;
    return {
      url: `http://127.0.0.1:${port}`,
      close: () =>
        new Promise(resolve => {
          server.close(() => resolve());
          server.closeAllConnections();
        }),
    };
  }

  /**
   * Makes the color light listen for local control, on this machine only. It
   * is a single light, as each has the same ports at an address of its own.
   */
  async listenLocal(
    options: FakeLocalLightOptions,
  ): Promise<RunningFakeLocalLight> {
    return listenLocal(options, {
      light: this.find(FAKE_GOVEE.colorLight),
      change: values => this.change(FAKE_GOVEE.colorLight, values),
    });
  }

  /** Answers the next cloud requests with status 429. */
  refuseRequests(count: number, options: { retryAfterSeconds?: number } = {}) {
    this.refusals = { count, retryAfterSeconds: options.retryAfterSeconds };
  }

  /** Changes a light as the Govee Home app would. */
  changeLight(deviceId: string, values: FakeGoveeValues) {
    this.change(deviceId, values as Record<string, number>);
    this.old.delete(deviceId);
  }

  /** Renames a device, as the Govee Home app would. */
  rename(deviceId: string, name: string) {
    this.find(deviceId).device.deviceName = name;
  }

  /** Gives a device a connection, or takes it away. */
  setOnline(deviceId: string, online: boolean) {
    this.find(deviceId).online = online;
  }

  /** Removes a device from the account. */
  removeDevice(deviceId: string) {
    this.devices.delete(deviceId);
  }

  /** The answer to a cloud request. */
  protected async answer(request: FakeRequest): Promise<FakeAnswer> {
    const { method, path, body } = request;
    if (request.apiKey !== FAKE_GOVEE.apiKey) {
      return { status: 401 };
    }
    if (this.refusals.count > 0) {
      this.refusals.count--;
      const { retryAfterSeconds } = this.refusals;
      return {
        ...TOO_MANY,
        ...(retryAfterSeconds !== undefined && {
          headers: { 'retry-after': String(retryAfterSeconds) },
        }),
      };
    }
    if (method === 'GET' && path === '/user/devices') {
      return this.isAllowed('devices')
        ? {
            body: {
              code: 200,
              message: 'success',
              data: [...this.devices.values()].map(({ device }) => device),
            },
          }
        : TOO_MANY;
    }
    if (
      method !== 'POST' ||
      !['/device/state', '/device/control'].includes(path)
    ) {
      return { status: 404, body: { code: 404, msg: 'Not Found' } };
    }
    const { requestId, payload } = body ?? {};
    if (!requestId || !payload?.sku || !payload.device) {
      return error(400, 'Missing Parameter');
    }
    const found = this.devices.get(payload.device);
    if (found?.device.sku !== payload.sku) {
      return error(400, 'devices not exist');
    }
    const answer =
      path === '/device/state'
        ? this.readState(found!)
        : this.control(found!, payload.capability);
    return 'code' in answer
      ? { body: { requestId, ...answer } }
      : (answer as FakeAnswer);
  }

  private async handle(request: IncomingMessage): Promise<FakeAnswer> {
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      chunks.push(chunk);
    }
    const text = Buffer.concat(chunks).toString('utf8');
    const path = (request.url ?? '/').split('?')[0];
    if (!path.startsWith('/router/api/v1/')) {
      return { status: 404 };
    }
    return this.answer({
      method: request.method!,
      path: path.replace('/router/api/v1', ''),
      apiKey: request.headers['govee-api-key'] as string | undefined,
      body: text ? JSON.parse(text) : undefined,
    });
  }

  private readState({ device, online, values }: FakeDevice): object {
    const id = device.device;
    if (!this.isAllowed('state', id)) {
      return TOO_MANY;
    }
    const old = this.old.get(id);
    const known = old && performance.now() < old.until ? old.values : values;
    return {
      code: 200,
      msg: 'success',
      payload: {
        sku: device.sku,
        device: id,
        capabilities: [
          {
            type: 'devices.capabilities.online',
            instance: 'online',
            state: { value: online },
          },
          ...device.capabilities!.map(({ type, instance }) => ({
            type,
            instance,
            // Empty is what Govee gives for what can't be read.
            state: { value: known[instance] ?? '' },
          })),
        ],
      },
    };
  }

  private control(fake: FakeDevice, capability: any): object {
    const { device, online, values } = fake;
    const id = device.device;
    if (!this.isAllowed('light', id) || !this.isAllowed('account')) {
      return TOO_MANY;
    }
    const { type, instance, value } = capability ?? {};
    const known = device.capabilities!.find(
      c => c.type === type && c.instance === instance,
    );
    if (!known) {
      return { code: 400, msg: 'devices not support this instance' };
    }
    const { min, max } = known.parameters?.range ?? { min: 0, max: 1 };
    if (!Number.isInteger(value)) {
      return { code: 400, msg: 'Invalid parameter type' };
    }
    if (value < min || value > max) {
      return { code: 400, msg: 'Parameter value out of range' };
    }
    if (!online) {
      return { code: 400, msg: 'Device is offline' };
    }
    this.commands.push({ deviceId: id, instance, value });
    this.old.set(id, {
      values: this.old.get(id)?.values ?? { ...values },
      until: performance.now() + this.stateDelayMs,
    });
    this.change(id, { [instance]: value });
    return {
      code: 200,
      msg: 'success',
      capability: { ...capability, state: { status: 'success' } },
    };
  }

  /** A light shows either a color or a temperature, so one ends the other. */
  private change(deviceId: string, change: Record<string, number>) {
    Object.assign(
      this.find(deviceId).values,
      change.colorRgb !== undefined && { colorTemperatureK: 0 },
      change.colorTemperatureK && { colorRgb: 0xffffff },
      change,
    );
  }

  private find(deviceId: string): FakeDevice {
    const found = this.devices.get(deviceId);
    if (!found) {
      throw new Error(`The fake Govee has no device '${deviceId}'`);
    }
    return found;
  }

  private isAllowed(limit: keyof typeof LIMITS, id = ''): boolean {
    if (!this.rateLimit) {
      return true;
    }
    const { perSecond, burst } = LIMITS[limit];
    const key = `${limit} ${id}`;
    const now = performance.now();
    // One more, as the network can bring requests closer together.
    const most = burst + 1;
    const { tokens, at } = this.buckets.get(key) ?? { tokens: most, at: now };
    const left = Math.min(most, tokens + ((now - at) * perSecond) / 1000);
    const allowed = left >= 1;
    this.buckets.set(key, { tokens: allowed ? left - 1 : left, at: now });
    return allowed;
  }
}
