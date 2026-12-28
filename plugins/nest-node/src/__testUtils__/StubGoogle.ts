import { createServer, IncomingMessage, Server } from 'http';
import { AddressInfo } from 'net';
import { ApiDevice, ApiEvent, ApiTraits } from '../google';
import recordedEvent from '../../docs/official-api/event-target-changed.json';
import recordedList from '../../docs/official-api/devices-list.json';

export const PROJECT = 'fake-project';
export const DEVICE_ID = 'fake-thermostat';
export const SUBSCRIPTION = 'projects/fake/subscriptions/nest';
export const SECRETS = {
  clientSecret: 'fake-client-secret',
  refreshToken: 'fake-refresh-token',
  accessToken: 'fake-access-token',
};

/** Has the setpoint of 65 °F, where the recorded list has 64 °F. */
export const RECORDED_EVENT = recordedEvent as ApiEvent;

export const deviceName = (id: string) =>
  `enterprises/${PROJECT}/devices/${id}`;

export interface StubAnswer {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

interface StubRequest {
  action: string;
  body: any;
}

/**
 * Google's APIs, with the thermostat that was recorded. It only does what it
 * is told: commands don't change the thermostat, or send events.
 */
export class StubGoogle {
  readonly requests: StubRequest[] = [];
  readonly acknowledged: string[] = [];
  devices: ApiDevice[] = structuredClone(recordedList.devices);
  /** Answers to give instead, for the next requests of an action. */
  readonly answers: Record<string, StubAnswer[]> = {};
  /** Answers to an action wait for this. */
  readonly gates: Record<string, Promise<unknown>> = {};
  private messages: string[] = [];
  private sent = 0;
  private server?: Server;

  async start(): Promise<string> {
    this.server = createServer(async (req, res) => {
      const answer = await this.answer(req);
      const { status, body, headers } = answer;
      res.writeHead(status, { 'content-type': 'application/json', ...headers });
      res.end(typeof body === 'string' ? body : JSON.stringify(body ?? {}));
    });
    await new Promise<void>(resolve => {
      this.server!.listen(0, '127.0.0.1', resolve);
    });
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  async stop() {
    this.server?.closeAllConnections();
    await new Promise(resolve => {
      this.server?.close(resolve);
    });
  }

  count(action: string) {
    return this.requests.filter(request => request.action === action).length;
  }

  /** The commands, such as `['ThermostatMode.SetMode', { mode: 'HEAT' }]`. */
  commands() {
    return this.requests
      .filter(({ action }) => action === 'command')
      .map(({ body }) => [
        body.command.replace('sdm.devices.commands.', ''),
        body.params,
      ]);
  }

  setTraits(traits: ApiTraits) {
    this.devices[0].traits = { ...this.devices[0].traits, ...traits };
  }

  sendEvent(event: ApiEvent | string) {
    const text = typeof event === 'string' ? event : JSON.stringify(event);
    this.messages.push(Buffer.from(text).toString('base64'));
  }

  private async answer(req: IncomingMessage): Promise<StubAnswer> {
    let text = '';
    for await (const chunk of req) {
      text += chunk;
    }
    const path = req.url!;
    const action =
      {
        '/token': 'token',
        [`/v1/enterprises/${PROJECT}/devices`]: 'list',
        [`/v1/${SUBSCRIPTION}:pull`]: 'pull',
        [`/v1/${SUBSCRIPTION}:acknowledge`]: 'acknowledge',
      }[path] ?? (path.endsWith(':executeCommand') ? 'command' : path);
    const body =
      action === 'token'
        ? Object.fromEntries(new URLSearchParams(text))
        : JSON.parse(text || '{}');
    this.requests.push({ action, body });
    if (
      action !== 'token' &&
      req.headers.authorization !== `Bearer ${SECRETS.accessToken}`
    ) {
      return { status: 401 };
    }
    // As it was when asked, however long the answer takes.
    const answer =
      this.answers[action]?.shift() ?? structuredClone(this.give(action, body));
    await this.gates[action];
    return answer;
  }

  private give(action: string, body: any): StubAnswer {
    switch (action) {
      case 'token':
        return {
          status: 200,
          body: { access_token: SECRETS.accessToken, expires_in: 3599 },
        };
      case 'list':
        return { status: 200, body: { devices: this.devices } };
      case 'command':
        return { status: 200 };
      case 'pull':
        return {
          status: 200,
          body: this.messages.length
            ? {
                receivedMessages: this.messages.splice(0).map(data => ({
                  ackId: `ack-${++this.sent}`,
                  message: { data },
                })),
              }
            : {},
        };
      case 'acknowledge':
        this.acknowledged.push(...body.ackIds);
        return { status: 200 };
      default:
        return { status: 404 };
    }
  }
}
