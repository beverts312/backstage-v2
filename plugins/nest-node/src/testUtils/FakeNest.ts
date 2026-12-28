import http, { IncomingMessage, ServerResponse } from 'http';
import { AddressInfo } from 'net';
import { setTimeout as sleep } from 'timers/promises';
import { ApiTraits, deviceIdOf, TRAITS } from '../google';
import { DEFAULT_LIMITS } from '../limits';
import { ECO_ON } from '../mapping';
import { WindowLimit } from '../WindowLimiter';
import {
  deviceName,
  FAKE_NEST,
  FakeDevice,
  fakeDevices,
  Targets,
} from './fixtures';

/** Options for a {@link FakeNest}. @public */
export interface FakeNestOptions {
  /** Refuse requests that come faster than Google allows. */
  rateLimit?: boolean;
  /** How long after a change its event can be pulled. */
  eventDelayMs?: number;
  /** How long a pull waits for an event before it gives none. */
  pullWaitMs?: number;
}

/** A fake Google that is listening. @public */
export interface RunningFakeNest {
  /** For `nest.apiUrl`. */
  url: string;
  close(): Promise<void>;
}

/** What can be different about a thermostat, with Google's names. @public */
export interface FakeNestValues {
  mode?: 'HEAT' | 'COOL' | 'HEATCOOL' | 'OFF';
  eco?: 'OFF' | 'MANUAL_ECO';
  /** For the mode that it is in, or gets. */
  heatCelsius?: number;
  coolCelsius?: number;
  /** What it measures. */
  ambientTemperatureCelsius?: number;
  ambientHumidityPercent?: number;
}

interface FakeAnswer {
  status?: number;
  headers?: Record<string, string>;
  body?: unknown;
}

interface Message {
  ackId: string;
  data: string;
  /** From when it can be pulled. */
  at: number;
}

/** Pub/Sub gives a message again when it is not acknowledged in this time. */
const ACK_DEADLINE_MS = 10_000;

/** An answer to a request that Google doesn't accept. */
class Refusal extends Error {
  constructor(
    readonly code: number,
    readonly status: string,
    message: string,
    readonly headers?: Record<string, string>,
  ) {
    super(message);
  }
}

const invalid = (message: string) =>
  new Refusal(400, 'INVALID_ARGUMENT', message);
const notNow = (message: string) =>
  new Refusal(400, 'FAILED_PRECONDITION', message);
const tooMany = (headers?: Record<string, string>) =>
  new Refusal(429, 'RESOURCE_EXHAUSTED', 'Rate limited.', headers);

/**
 * Behaves like Google for the part that the Nest plugins use: signing in, the
 * Smart Device Management API, and the Pub/Sub subscription with its events.
 * Its devices are in {@link FAKE_NEST}.
 *
 * Use `listen` for a server of its own, or mount `handler` in another one.
 *
 * @public
 */
export class FakeNest {
  /** The commands that were carried out, oldest first. */
  readonly commands: Array<{
    deviceId: string;
    command: string;
    params: Record<string, unknown>;
  }> = [];

  private readonly devices = new Map<string, FakeDevice>(
    fakeDevices().map(fake => [deviceIdOf(fake.device.name), fake]),
  );
  private readonly rateLimit: boolean;
  private readonly eventDelayMs: number;
  private readonly pullWaitMs: number;
  private readonly requests = new Map<string, number[]>();
  private messages: Message[] = [];
  private messageCount = 0;
  /** Google sends no events until the devices were listed once. */
  private isListed = false;
  private isSignInRevoked = false;
  private refusals = { count: 0, retryAfterSeconds: undefined as unknown };

  constructor(options: FakeNestOptions = {}) {
    this.rateLimit = options.rateLimit ?? true;
    this.eventDelayMs = options.eventDelayMs ?? 500;
    this.pullWaitMs = options.pullWaitMs ?? 5_000;
  }

  /** Handles a request; paths are relative to where it is mounted. */
  readonly handler = (request: IncomingMessage, response: ServerResponse) => {
    this.handle(request, response)
      .catch((error): FakeAnswer => {
        const { code, status, message, headers } =
          error instanceof Refusal ? error : invalid(String(error));
        return {
          status: code,
          headers,
          body: { error: { code, message, status } },
        };
      })
      .then(({ status = 200, headers, body = {} }) => {
        response.writeHead(status, {
          'content-type': 'application/json',
          ...headers,
        });
        response.end(JSON.stringify(body));
      });
  };

  /** Serves the APIs on a free port of this machine. */
  async listen(): Promise<RunningFakeNest> {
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

  /** Answers the next requests about devices with status 429. */
  refuseRequests(count: number, options: { retryAfterSeconds?: number } = {}) {
    this.refusals = { count, retryAfterSeconds: options.retryAfterSeconds };
  }

  /** Ends the sign-in, as if the user removed the access. */
  revokeSignIn() {
    this.isSignInRevoked = true;
  }

  /** Changes a thermostat, as someone who stands in front of it would. */
  changeThermostat(deviceId: string, values: FakeNestValues) {
    const { device, targets } = this.find(deviceId);
    const { traits } = device;
    if (values.mode) {
      traits[TRAITS.mode] = { ...traits[TRAITS.mode], mode: values.mode };
    }
    if (values.eco) {
      traits[TRAITS.eco] = { ...traits[TRAITS.eco], mode: values.eco };
    }
    const mode = String(traits[TRAITS.mode]!.mode);
    const { heatCelsius, coolCelsius } = values;
    targets[mode] = {
      ...targets[mode],
      ...(heatCelsius !== undefined && { heatCelsius }),
      ...(coolCelsius !== undefined && { coolCelsius }),
    };
    const isEco = traits[TRAITS.eco]?.mode === ECO_ON;
    traits[TRAITS.setpoint] = isEco ? {} : { ...targets[mode] };
    // As recorded: these three always come together.
    const changed: string[] = Object.keys(values).some(
      key => !key.startsWith('ambient'),
    )
      ? [TRAITS.mode, TRAITS.eco, TRAITS.setpoint]
      : [];
    for (const [name, key] of [
      [TRAITS.temperature, 'ambientTemperatureCelsius'],
      [TRAITS.humidity, 'ambientHumidityPercent'],
    ] as const) {
      if (values[key] !== undefined) {
        traits[name] = { [key]: values[key] };
        changed.push(name);
      }
    }
    const status = this.getHvacStatus(traits, targets[mode], isEco);
    if (status !== traits[TRAITS.hvac]?.status) {
      traits[TRAITS.hvac] = { status };
      changed.push(TRAITS.hvac);
    }
    this.sendTraits(deviceId, changed);
  }

  /** Renames a device, as the app would. */
  rename(deviceId: string, customName: string) {
    this.find(deviceId).device.traits[TRAITS.info] = { customName };
    this.sendTraits(deviceId, [TRAITS.info]);
  }

  /** Gives a device a connection, or takes it away. */
  setOnline(deviceId: string, online: boolean) {
    this.find(deviceId).device.traits[TRAITS.connectivity] = {
      status: online ? 'ONLINE' : 'OFFLINE',
    };
    this.sendTraits(deviceId, [TRAITS.connectivity]);
  }

  /** Removes a device from the home. */
  removeDevice(deviceId: string) {
    this.find(deviceId);
    this.devices.delete(deviceId);
    this.sendEvent({
      relationUpdate: {
        type: 'DELETED',
        subject: `enterprises/${FAKE_NEST.projectId}/structures/fake-home`,
        object: deviceName(deviceId),
      },
    });
  }

  private async handle(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<FakeAnswer> {
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      chunks.push(chunk);
    }
    const text = Buffer.concat(chunks).toString('utf8');
    const route = `${request.method} ${(request.url ?? '/').split('?')[0]}`;
    if (route === 'POST /token') {
      return this.signIn(new URLSearchParams(text));
    }
    if (
      this.isSignInRevoked ||
      request.headers.authorization !== `Bearer ${FAKE_NEST.accessToken}`
    ) {
      throw new Refusal(
        401,
        'UNAUTHENTICATED',
        'Request had invalid authentication credentials.',
      );
    }
    const body = text ? JSON.parse(text) : {};
    const subscription = `POST /v1/${FAKE_NEST.subscription}`;
    if (route === `${subscription}:pull`) {
      return this.pull(body.maxMessages, response);
    }
    if (route === `${subscription}:acknowledge`) {
      this.messages = this.messages.filter(
        ({ ackId }) => !body.ackIds.includes(ackId),
      );
      return {};
    }
    if (this.refusals.count > 0) {
      this.refusals.count--;
      const { retryAfterSeconds } = this.refusals;
      throw tooMany(
        retryAfterSeconds === undefined
          ? undefined
          : { 'retry-after': String(retryAfterSeconds) },
      );
    }
    const devices = `/v1/enterprises/${FAKE_NEST.projectId}/devices`;
    if (route === `GET ${devices}`) {
      this.checkLimits('list', DEFAULT_LIMITS.reads);
      this.isListed = true;
      return {
        body: { devices: [...this.devices.values()].map(fake => fake.device) },
      };
    }
    const [, id] =
      /^POST .+\/devices\/([^/:]+):executeCommand$/.exec(route) ?? [];
    if (id && route.startsWith(`POST ${devices}/`)) {
      return this.execute(id, body.command, body.params ?? {});
    }
    throw new Refusal(404, 'NOT_FOUND', 'Not found.');
  }

  private signIn(params: URLSearchParams): FakeAnswer {
    const { clientId, clientSecret, refreshToken, accessToken } = FAKE_NEST;
    if (
      params.get('client_id') !== clientId ||
      params.get('client_secret') !== clientSecret
    ) {
      return { status: 401, body: { error: 'invalid_client' } };
    }
    if (this.isSignInRevoked || params.get('refresh_token') !== refreshToken) {
      return { status: 400, body: { error: 'invalid_grant' } };
    }
    return {
      body: {
        access_token: accessToken,
        expires_in: 3599,
        token_type: 'Bearer',
      },
    };
  }

  private execute(
    id: string,
    name: string,
    params: Record<string, unknown>,
  ): FakeAnswer {
    const fake = this.devices.get(id);
    if (!fake) {
      throw new Refusal(404, 'NOT_FOUND', 'Device not found.');
    }
    this.checkLimits(`command ${id}`, DEFAULT_LIMITS.thermostat);
    this.checkLimits('command', DEFAULT_LIMITS.account);
    const { traits } = fake.device;
    if (traits[TRAITS.connectivity]?.status !== 'ONLINE') {
      throw notNow('The device is offline.');
    }
    const command = String(name).replace('sdm.devices.commands.', '');
    this.changeThermostat(id, this.toValues(command, params, traits));
    this.commands.push({ deviceId: id, command, params });
    return {};
  }

  /** Checks a command as Google does. */
  private toValues(
    command: string,
    params: Record<string, unknown>,
    traits: ApiTraits,
  ): FakeNestValues {
    const [trait, action] = command.split('.');
    if (action === 'SetMode') {
      const known =
        trait === 'ThermostatMode'
          ? traits[TRAITS.mode]
          : trait === 'ThermostatEco' && traits[TRAITS.eco];
      if (!known) {
        throw invalid('Command not supported by the device.');
      }
      if (!(known.availableModes as unknown[]).includes(params.mode)) {
        throw invalid('Mode not supported by the device.');
      }
      return trait === 'ThermostatMode'
        ? { mode: params.mode as FakeNestValues['mode'] }
        : { eco: params.mode as FakeNestValues['eco'] };
    }
    const [mode, keys] =
      (trait === 'ThermostatTemperatureSetpoint' &&
        {
          SetHeat: ['HEAT', ['heatCelsius']] as const,
          SetCool: ['COOL', ['coolCelsius']] as const,
          SetRange: ['HEATCOOL', ['heatCelsius', 'coolCelsius']] as const,
        }[action]) ||
      [];
    if (!keys) {
      throw invalid('Command not supported by the device.');
    }
    if (traits[TRAITS.eco]?.mode === ECO_ON) {
      throw notNow('Command not allowed when thermostat in MANUAL_ECO mode.');
    }
    if (traits[TRAITS.mode]?.mode !== mode) {
      throw notNow('Command not allowed in current thermostat mode.');
    }
    const values: Targets = {};
    for (const key of keys) {
      if (typeof params[key] !== 'number') {
        throw invalid(`${key} must be a number.`);
      }
      values[key] = params[key] as number;
    }
    if (mode === 'HEATCOOL' && values.heatCelsius! >= values.coolCelsius!) {
      throw invalid('Cool value must be greater than heat value.');
    }
    return values;
  }

  /** What the system does now, without the delays that a real one has. */
  private getHvacStatus(traits: ApiTraits, targets: Targets, isEco: boolean) {
    const mode = String(traits[TRAITS.mode]?.mode);
    const { heatCelsius, coolCelsius } = (
      isEco ? traits[TRAITS.eco] : targets
    ) as Targets;
    const now = Number(traits[TRAITS.temperature]?.ambientTemperatureCelsius);
    if (mode.startsWith('HEAT') && heatCelsius! > now) {
      return 'HEATING';
    }
    if (mode.endsWith('COOL') && coolCelsius! < now) {
      return 'COOLING';
    }
    return 'OFF';
  }

  private sendTraits(deviceId: string, names: string[]) {
    const { traits } = this.find(deviceId).device;
    this.sendEvent({
      resourceUpdate: {
        name: deviceName(deviceId),
        traits: Object.fromEntries(names.map(name => [name, traits[name]])),
      },
    });
  }

  private sendEvent(event: object) {
    if (!this.isListed) {
      return;
    }
    const id = String(++this.messageCount);
    this.messages.push({
      ackId: `fake-ack-${id}`,
      data: Buffer.from(
        JSON.stringify({
          eventId: `fake-event-${id}`,
          timestamp: new Date().toISOString(),
          ...event,
        }),
      ).toString('base64'),
      at: performance.now() + this.eventDelayMs,
    });
  }

  private async pull(
    maxMessages: number,
    response: ServerResponse,
  ): Promise<FakeAnswer> {
    const end = performance.now() + this.pullWaitMs;
    for (;;) {
      if (response.destroyed) {
        // Don't take messages for someone who is gone.
        return {};
      }
      const now = performance.now();
      const found = this.messages
        .filter(({ at }) => at <= now)
        .slice(0, maxMessages);
      if (found.length) {
        found.forEach(message => {
          message.at = now + ACK_DEADLINE_MS;
        });
        return {
          body: {
            receivedMessages: found.map(({ ackId, data }) => ({
              ackId,
              message: { data },
            })),
          },
        };
      }
      if (now >= end) {
        return {};
      }
      await sleep(Math.min(20, end - now));
    }
  }

  private find(deviceId: string): FakeDevice {
    const found = this.devices.get(deviceId);
    if (!found) {
      throw new Error(`The fake Nest has no device '${deviceId}'`);
    }
    return found;
  }

  private checkLimits(key: string, limits: WindowLimit[]) {
    if (!this.rateLimit) {
      return;
    }
    const now = performance.now();
    const times = this.requests.get(key) ?? [];
    // One more, as the network can bring requests closer together.
    if (
      limits.some(
        ({ count, ms }) => times.filter(at => at > now - ms).length > count,
      )
    ) {
      throw tooMany();
    }
    this.requests.set(key, [...times, now]);
  }
}
