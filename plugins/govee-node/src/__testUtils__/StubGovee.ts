import http from 'http';
import { AddressInfo } from 'net';

export const API_KEY = 'very-secret-key';
export const COLOR = 'AA:BB:CC:DD:EE:FF:00:01';
export const WHITE = 'AA:BB:CC:DD:EE:FF:00:02';

const range = (instance: string, min: number, max: number) => ({
  type: `devices.capabilities.${
    instance === 'brightness' ? 'range' : 'color_setting'
  }`,
  instance,
  parameters: { dataType: 'INTEGER', range: { min, max, precision: 1 } },
});
const power = {
  type: 'devices.capabilities.on_off',
  instance: 'powerSwitch',
  parameters: {
    dataType: 'ENUM',
    options: [
      { name: 'on', value: 1 },
      { name: 'off', value: 0 },
    ],
  },
};

const DEVICES = [
  {
    sku: 'H6199',
    device: COLOR,
    deviceName: 'TV backlight',
    type: 'devices.types.light',
    capabilities: [
      power,
      range('brightness', 1, 100),
      range('colorRgb', 0, 16777215),
      range('colorTemperatureK', 2000, 9000),
      { type: 'devices.capabilities.dynamic_scene', instance: 'lightScene' },
    ],
  },
  {
    sku: 'H6000',
    device: WHITE,
    deviceName: 'Hallway',
    type: 'devices.types.light',
    capabilities: [power, range('brightness', 1, 254)],
  },
  {
    sku: 'H5179',
    device: 'AA:BB:CC:DD:EE:FF:00:03',
    deviceName: 'Fridge',
    type: 'devices.types.thermometer',
    capabilities: [],
  },
  {
    sku: 'SameModeGroup',
    device: '1234',
    deviceName: 'All',
    type: 'devices.types.light',
    capabilities: [power],
  },
  {
    sku: 'H6001',
    device: 'AA:BB:CC:DD:EE:FF:00:04',
    deviceName: 'Bluetooth only',
    type: 'devices.types.light',
    capabilities: [],
  },
];

type Values = Record<string, number | boolean | string>;
interface Answer {
  status?: number;
  headers?: Record<string, string>;
  body?: unknown;
}

/** Answers like Govee's cloud, and remembers what it was asked. */
export class StubGovee {
  devices = structuredClone(DEVICES) as any[];
  values: Record<string, Values> = {
    [COLOR]: {
      online: true,
      powerSwitch: 1,
      brightness: 50,
      colorRgb: 0xff0000,
      colorTemperatureK: 0,
    },
    [WHITE]: { online: true, powerSwitch: 0, brightness: 127 },
  };
  requests: Array<{ path: string; body: any; headers: any }> = [];
  /** Answers to give instead, for the next requests. */
  answers: Answer[] = [];
  /** Requests wait for this. */
  gate: Promise<unknown> = Promise.resolve();
  private server?: http.Server;

  async listen() {
    this.server = http.createServer(async (request, response) => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) {
        chunks.push(chunk as Buffer);
      }
      const text = Buffer.concat(chunks).toString();
      const path = request.url!.replace('/router/api/v1', '');
      const body = text ? JSON.parse(text) : undefined;
      this.requests.push({ path, body, headers: request.headers });
      const special = this.answers.shift();
      // As it was when asked, however long the answer takes.
      const answer = special ?? { body: this.answer(path, body?.payload) };
      await this.gate;
      response.writeHead(answer.status ?? 200, answer.headers);
      response.end(
        typeof answer.body === 'string'
          ? answer.body
          : JSON.stringify(answer.body ?? {}),
      );
    });
    await new Promise<void>(resolve =>
      this.server!.listen(0, '127.0.0.1', resolve),
    );
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  async close() {
    this.server?.closeAllConnections();
    await new Promise(resolve => this.server?.close(resolve));
  }

  count(path: string) {
    return this.requests.filter(request => request.path === path).length;
  }

  /** The commands, such as `['powerSwitch', 1]`. */
  commands() {
    return this.requests
      .filter(({ path }) => path === '/device/control')
      .map(({ body }) => body.payload.capability)
      .map(({ instance, value }) => [instance, value]);
  }

  private answer(path: string, payload: any) {
    if (path === '/user/devices') {
      return { code: 200, message: 'success', data: this.devices };
    }
    const device = this.devices.find(
      d => d.device === payload.device && d.sku === payload.sku,
    );
    const values = this.values[payload.device];
    if (!device || !values) {
      return { code: 400, msg: 'devices not exist' };
    }
    if (path === '/device/state') {
      return {
        code: 200,
        msg: 'success',
        payload: {
          ...payload,
          capabilities: Object.entries(values).map(([instance, value]) => ({
            type:
              instance === 'online'
                ? 'devices.capabilities.online'
                : device.capabilities.find((c: any) => c.instance === instance)
                    .type,
            instance,
            state: { value },
          })),
        },
      };
    }
    const { type, instance, value } = payload.capability;
    if (
      !device.capabilities.some(
        (c: any) => c.type === type && c.instance === instance,
      )
    ) {
      return { code: 400, msg: 'devices not support this instance' };
    }
    values[instance] = value;
    if (instance === 'colorRgb') values.colorTemperatureK = 0;
    return { code: 200, msg: 'success' };
  }
}
