import { RingDetection } from '@beverts312/backstage-plugin-ring-common';
import { createHmac, randomUUID } from 'node:crypto';
import {
  createServer,
  IncomingHttpHeaders,
  IncomingMessage,
  ServerResponse,
} from 'node:http';
import { AddressInfo } from 'node:net';
import { RingLink } from '../RingLinks';
import { Sealer } from '../seal';
import { MAX_RECORDING_MS } from '../splitRecording';
import { RingLinkStore } from '../types';
import {
  FAKE_RING,
  FakeDevice,
  fakeDevices,
  FakeRecording,
  pastRecordings,
} from './fixtures';
import { CLIP, SNAPSHOT } from './media';
import { MemoryLinkStore } from './MemoryLinkStore';

/** Options for a {@link FakeRing}. @public */
export interface FakeRingOptions {
  /** Where to send webhooks. Without it, there are none. */
  webhookUrl?: string;
  /** How many events are on a page. */
  pageSize?: number;
}

/** A fake Ring that is listening. @public */
export interface RunningFakeRing {
  /** For `ring.apiUrl`. */
  url: string;
  close(): Promise<void>;
}

/** Something to make happen at a device. @public */
export interface FakeRingEvent {
  type: 'motion' | 'ding';
  /** What moved. */
  detection?: RingDetection;
  /** Its recording can only be had after this. */
  seconds?: number;
}

/**
 * - `not-ready`: Ring isn't done with it (425)
 * - `missing`: there is none (416)
 * - `partial`: only the first half (206)
 *
 * @public
 */
export type FakeRecordingAnswer = 'not-ready' | 'missing' | 'partial';

interface FakeAnswer {
  status?: number;
  headers?: Record<string, string>;
  body?: object | string | Buffer;
}

interface FakeRequest {
  method: string;
  url: URL;
  headers: IncomingHttpHeaders;
  text: string;
  /** Where the fake is mounted, as others see it. */
  baseUrl: string;
}

const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;
const TOKEN_MS = 4 * HOUR_MS;
const CODE_MS = 60_000;

const SUB_TYPES: Record<RingDetection, string> = {
  person: 'human',
  vehicle: 'vehicle',
  animal: 'animal',
  other: 'motion',
};

/** An answer to a request that Ring doesn't accept. */
class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly headers?: Record<string, string>,
  ) {
    super(code);
  }
}

const invalid = () => new Refusal(400, 'INVALID_PAYLOAD');

/**
 * Behaves like Ring for the part that the Ring plugins use: linking, tokens, devices,
 * events, recordings, snapshots, live sessions and webhooks. Its app, account and devices
 * are in {@link FAKE_RING}, and the account is linked from the start.
 *
 * Use `listen` for a server of its own, or mount `handler` in another one.
 *
 * @public
 */
export class FakeRing {
  /** When the account was linked, in ms since 1970. */
  linkedAt = Date.now() - 3 * DAY_MS;
  /** Where to send webhooks. Without it, there are none. */
  webhookUrl?: string;

  private readonly devices = new Map<string, FakeDevice>(
    fakeDevices().map(device => [device.id, device]),
  );
  private readonly recordings: FakeRecording[] = pastRecordings(Date.now());
  private readonly pageSize: number;
  private readonly accessTokens = new Map<string, number>([
    [FAKE_RING.accessToken, Date.now() + TOKEN_MS],
  ]);
  private readonly refreshTokens = new Set<string>([FAKE_RING.refreshToken]);
  private readonly codes = new Map<string, number>();
  private readonly nonces = new Set<string>();
  private readonly snapshots = new Map<string, number | undefined>();
  private readonly sessions = new Map<string, number>();
  private tokenCount = 1;
  private refusals = { count: 0, retryAfterSeconds: 1 };
  private recordingAnswers: FakeRecordingAnswer[] = [];

  constructor(options: FakeRingOptions = {}) {
    this.webhookUrl = options.webhookUrl;
    this.pageSize = options.pageSize ?? 5;
  }

  /** Handles a request; paths are relative to where it is mounted. */
  readonly handler = (request: IncomingMessage, response: ServerResponse) => {
    this.handle(request)
      .catch((error): FakeAnswer => {
        const { status, code, headers } =
          error instanceof Refusal ? error : invalid();
        return {
          status,
          headers,
          body: { errors: [{ id: randomUUID(), status: `${status}`, code }] },
        };
      })
      .then(({ status = 200, headers, body = '' }) => {
        const isJson = typeof body === 'object' && !Buffer.isBuffer(body);
        const data = isJson ? JSON.stringify(body) : (body as string | Buffer);
        response.writeHead(status, {
          'content-type': isJson ? 'application/json' : 'text/plain',
          'content-length': Buffer.byteLength(data),
          ...headers,
        });
        response.end(data);
      });
  };

  /** Serves the APIs on a free port of this machine. */
  async listen(): Promise<RunningFakeRing> {
    const server = createServer(this.handler);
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

  /** For `useLinkStore`: has the link of the account, for this `ring.tokenKey`. */
  createLinkStore(tokenKey: string): RingLinkStore {
    const link: RingLink = {
      accessToken: FAKE_RING.accessToken,
      refreshToken: FAKE_RING.refreshToken,
      expiresAt: this.accessTokens.get(FAKE_RING.accessToken) ?? 0,
      accountId: FAKE_RING.accountId,
      hardwareId: FAKE_RING.hardwareId,
      linkedAt: this.linkedAt,
      refreshedAt: Date.now(),
    };
    return new MemoryLinkStore(new Sealer(tokenKey).seal(JSON.stringify(link)));
  }

  /**
   * Links the account as Ring does when someone adds the app: sends a code to `tokenUrl`,
   * and gives the page to open in the browser. Ring can send more than one code.
   */
  async startLink(options: {
    tokenUrl: string;
    linkUrl: string;
    codes?: number;
  }): Promise<string> {
    for (let i = 0; i < (options.codes ?? 1); i++) {
      const code = randomUUID();
      this.codes.set(code, Date.now() + CODE_MS);
      const { ok, status } = await fetch(options.tokenUrl, {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          client_id: FAKE_RING.clientId,
        }),
      });
      if (!ok) {
        throw new Error(`The token URL answered with status ${status}`);
      }
    }
    const time = String(Date.now());
    const nonce = createHmac('sha256', FAKE_RING.hmacKey)
      .update(`${time}:${FAKE_RING.accountId}`)
      .digest('base64url');
    this.nonces.add(nonce);
    const url = new URL(options.linkUrl);
    url.searchParams.set('nonce', nonce);
    url.searchParams.set('time', time);
    return url.href;
  }

  /** Removes the app from the account, as someone does at Ring. */
  async unlink() {
    this.accessTokens.clear();
    this.refreshTokens.clear();
    await this.sendWebhook('app_integration_removed', FAKE_RING.accountId, {
      source_type: 'accounts',
    });
  }

  /** Makes the access tokens expire. The last refresh token still works. */
  expireAccessTokens() {
    this.accessTokens.clear();
  }

  /** Answers the next requests to the API with status 429. */
  refuseRequests(count: number, options: { retryAfterSeconds?: number } = {}) {
    this.refusals = {
      count,
      retryAfterSeconds: options.retryAfterSeconds ?? 1,
    };
  }

  /** Answers the next requests for recordings with these, one after the other. */
  answerRecordings(...answers: FakeRecordingAnswer[]) {
    this.recordingAnswers = answers;
  }

  /** Makes something happen now. Resolves when the webhook was delivered. */
  async trigger(deviceId: string, event: FakeRingEvent) {
    const device = this.find(deviceId);
    const { type, detection = 'other', seconds = 10 } = event;
    if (!device.online || (type === 'ding' && !device.hasButton)) {
      throw new Error(`${device.name} can not do this`);
    }
    const start = Date.now();
    this.recordings.push({
      id: `ava1.ring.event.FAKE-${randomUUID()}`,
      deviceId,
      type,
      start,
      end: start + seconds * 1000,
      preroll: null,
    });
    await (type === 'ding'
      ? this.sendWebhook('button_press', deviceId)
      : this.sendWebhook('motion_detected', deviceId, {
          sub_type: SUB_TYPES[detection],
        }));
  }

  /** How many live sessions were started and not ended. They don't end by themselves. */
  get liveCount(): number {
    return this.sessions.size;
  }

  /** Gives a device a connection, or takes it away. */
  async setOnline(deviceId: string, online: boolean) {
    this.find(deviceId).online = online;
    await this.sendWebhook(
      online ? 'device_online' : 'device_offline',
      deviceId,
    );
  }

  /** Removes a device from the account. */
  async removeDevice(deviceId: string) {
    this.find(deviceId);
    this.devices.delete(deviceId);
    await this.sendWebhook('device_removed', deviceId);
  }

  /** Sends a signed webhook. Gives its status, or undefined without a `webhookUrl`. */
  async sendWebhook(
    type: string,
    source: string,
    attributes: object = {},
    options: { requestId?: string; hmacKey?: string } = {},
  ): Promise<number | undefined> {
    if (!this.webhookUrl) {
      return undefined;
    }
    const timestamp = Date.now();
    const body = JSON.stringify({
      meta: {
        version: '1.1',
        time: new Date(timestamp).toISOString(),
        request_id: options.requestId ?? randomUUID(),
        account_id: FAKE_RING.accountId,
      },
      data: {
        id: `${source}_${type}_${timestamp}`,
        type,
        attributes: {
          source,
          source_type: 'devices',
          timestamp,
          ...attributes,
        },
        relationships: {
          devices: { links: { self: `/v1/devices/${source}` } },
        },
      },
    });
    const signature = createHmac('sha256', options.hmacKey ?? FAKE_RING.hmacKey)
      .update(body)
      .digest('hex');
    const response = await fetch(this.webhookUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-signature': `sha256=${signature}`,
      },
      body,
    });
    await response.body?.cancel();
    return response.status;
  }

  private find(deviceId: string): FakeDevice {
    const device = this.devices.get(deviceId);
    if (!device) {
      throw new Refusal(404, 'DEVICE_NOT_FOUND');
    }
    return device;
  }

  private async handle(message: IncomingMessage): Promise<FakeAnswer> {
    const chunks: Buffer[] = [];
    for await (const chunk of message) {
      chunks.push(chunk);
    }
    const origin = `http://${message.headers.host}`;
    // Express takes the path of the mount off `url`.
    const { baseUrl = '' } = message as { baseUrl?: string };
    const request: FakeRequest = {
      method: message.method!,
      url: new URL(message.url ?? '/', origin),
      headers: message.headers,
      text: Buffer.concat(chunks).toString('utf8'),
      baseUrl: `${origin}${baseUrl}`,
    };
    const { headers, url } = request;
    const route = `${request.method} ${url.pathname}`;
    if (route === 'GET /v1/download') {
      return this.download(url.searchParams.get('security_token') ?? '');
    }
    if (!headers['user-agent'] || !headers.hardware_id) {
      throw new Refusal(406, 'NOT_ACCEPTABLE');
    }
    if (route === 'POST /oauth/token') {
      return this.grant(new URLSearchParams(request.text));
    }
    const token = headers.authorization?.replace(/^Bearer /, '') ?? '';
    if (!((this.accessTokens.get(token) ?? 0) > Date.now())) {
      throw new Refusal(401, 'UNAUTHORIZED');
    }
    if (this.refusals.count > 0) {
      this.refusals.count--;
      throw new Refusal(429, 'TOO_MANY_REQUESTS', {
        'retry-after': String(this.refusals.retryAfterSeconds),
      });
    }
    return this.answer(route, request);
  }

  private answer(route: string, request: FakeRequest): FakeAnswer {
    if (route === 'GET /v1/users/me') {
      return {
        body: {
          data: {
            type: 'users',
            id: FAKE_RING.accountId,
            attributes: {
              first_name: 'Jane',
              last_name: 'Example',
              email: FAKE_RING.email,
            },
          },
        },
      };
    }
    if (request.url.pathname === '/v1/accounts/me/app-integrations') {
      return this.integrate(request);
    }
    if (route === 'GET /v1/devices') {
      return { body: this.listDevices() };
    }
    const [, method, history, id, rest] =
      /^(\w+) \/v1(\/history)?\/devices\/([^/]+)\/(.+)$/.exec(route) ?? [];
    if (!id) {
      throw new Refusal(404, 'NOT_FOUND');
    }
    const device = this.find(decodeURIComponent(id));
    switch (`${method} ${history ?? ''}/${rest}`) {
      case 'GET /history/events':
        return this.listEvents(device, request.url);
      case 'POST /media/video/download':
        return this.record(device, JSON.parse(request.text));
      case 'POST /media/image/download':
        return this.snap(device, JSON.parse(request.text), request);
      case 'POST /media/streaming/whep/sessions':
        return this.startLive(device, request);
      default:
    }
    const session = /^media\/streaming\/whep\/sessions\/(.+)$/.exec(rest)?.[1];
    if (method === 'DELETE' && session) {
      if (!request.url.searchParams.has('location')) {
        throw invalid();
      }
      this.sessions.delete(session);
      return {};
    }
    throw new Refusal(404, 'NOT_FOUND');
  }

  private grant(params: URLSearchParams): FakeAnswer {
    if (
      params.get('client_id') !== FAKE_RING.clientId ||
      params.get('client_secret') !== FAKE_RING.clientSecret
    ) {
      return { status: 401, body: { error: 'invalid_client' } };
    }
    const code = params.get('code') ?? '';
    const isGranted =
      params.get('grant_type') === 'authorization_code'
        ? (this.codes.get(code) ?? 0) > Date.now()
        : this.refreshTokens.delete(params.get('refresh_token') ?? '');
    // Each works once.
    this.codes.delete(code);
    if (!isGranted) {
      return { status: 400, body: { error: 'invalid_grant' } };
    }
    const number = ++this.tokenCount;
    const accessToken = `fake-access-token-${number}`;
    const refreshToken = `fake-refresh-token-${number}`;
    this.accessTokens.set(accessToken, Date.now() + TOKEN_MS);
    this.refreshTokens.add(refreshToken);
    return {
      body: {
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_in: TOKEN_MS / 1000,
        token_type: 'Bearer',
      },
    };
  }

  private integrate({ method, text }: FakeRequest): FakeAnswer {
    if (method === 'DELETE') {
      // Only the account can remove an app that was linked from Ring.
      throw new Refusal(403, 'REQUEST_FORBIDDEN');
    }
    const { nonce, status } = JSON.parse(text);
    if (method === 'POST') {
      if (!this.nonces.delete(nonce)) {
        throw new Refusal(400, 'INVALID_NONCE');
      }
      this.linkedAt = Date.now();
      this.sendWebhook('app_integration_added', FAKE_RING.accountId, {
        source_type: 'accounts',
      }).catch(() => {});
    } else if (method !== 'PATCH' || status !== 'completed') {
      throw invalid();
    }
    return {
      body: {
        data: {
          type: 'app-integrations',
          id: `ava1.ring.client.${FAKE_RING.clientId}`,
          attributes: { status: method === 'POST' ? 'awaiting' : status },
        },
      },
    };
  }

  private listDevices() {
    const devices = [...this.devices.values()];
    const ref = (id: string, type: string, part: string) => ({
      data: { type, id: `${id}.${part}` },
    });
    return {
      data: devices.map(({ id, name }) => ({
        type: 'devices',
        id,
        attributes: { name },
        relationships: {
          status: ref(id, 'device-status', 'status'),
          capabilities: ref(id, 'device-capabilities', 'capabilities'),
        },
      })),
      included: devices.flatMap(({ id, online, hasButton, hasBattery }) => [
        {
          type: 'device-status',
          id: `${id}.status`,
          attributes: {
            online,
            reported_at: online ? new Date().toISOString() : null,
          },
        },
        {
          type: 'device-capabilities',
          id: `${id}.capabilities`,
          attributes: {
            video: { codecs: ['AVC'], ratio: '16:9', max_resolution: 1080 },
            motion_detection: { configurations: ['enabled'] },
            ...(hasButton && { button_press: { supported: true } }),
            ...(hasBattery && { battery_status: { supported: true } }),
          },
        },
      ]),
    };
  }

  /** The filter `event_types` does nothing, as at the real one. */
  private listEvents({ id }: FakeDevice, { searchParams }: URL): FakeAnswer {
    const before = Number(searchParams.get('page[key]') ?? Infinity);
    const events = this.recordings
      .filter(
        ({ deviceId, start, end }) =>
          deviceId === id &&
          start >= this.linkedAt &&
          start < before &&
          end <= Date.now(),
      )
      .sort((a, b) => b.start - a.start)
      .slice(0, this.pageSize);
    const last = events.at(-1);
    const next = `/v1/history/devices/${id}/events?page[key]=${last?.start}`;
    return {
      body: {
        data: events.map(event => ({
          type: 'history-events',
          id: event.id,
          attributes: {
            event_type: event.type,
            is_third_party_reviewed: false,
            start: event.start,
            end: event.end,
            preroll_offset: event.preroll,
          },
          relationships: { source: { data: { type: 'devices', id } } },
        })),
        links: last ? { next } : {},
      },
    };
  }

  private record({ id }: FakeDevice, body: any): FakeAnswer {
    const { timestamp, duration } = body;
    if (!(timestamp > 0 && duration > 0 && duration <= MAX_RECORDING_MS)) {
      throw invalid();
    }
    this.checkRange(timestamp);
    const end = timestamp + duration;
    const recording = this.recordings.find(
      event =>
        event.deviceId === id && event.start < end && event.end > timestamp,
    );
    const answer = this.recordingAnswers.shift();
    if (!recording || answer === 'missing') {
      throw new Refusal(416, 'MEDIA_NOT_FOUND');
    }
    if (recording.end > Date.now() || answer === 'not-ready') {
      throw new Refusal(425, 'RECORDING_NOT_READY');
    }
    const isPartial =
      answer === 'partial' ||
      recording.start > timestamp ||
      recording.end < end;
    return {
      status: isPartial ? 206 : 200,
      headers: {
        'content-type': 'video/mp4',
        'x-media-timestamp': `${Math.max(timestamp, recording.start)}`,
        ...(isPartial && { 'x-media-length': `${Math.ceil(duration / 2)}` }),
      },
      body: CLIP,
    };
  }

  /** Always sends elsewhere, which then can still say that there is no image. */
  private snap(
    { id, online }: FakeDevice,
    body: any,
    { baseUrl }: FakeRequest,
  ): FakeAnswer {
    let taken: number | undefined;
    if (body.type === 'latest_in_range') {
      const { start_timestamp: start, end_timestamp: end } = body;
      if (!(start > 0 && end >= start && end - start <= DAY_MS)) {
        throw invalid();
      }
      this.checkRange(start);
      taken = online ? Math.max(start, end - 30_000) : undefined;
    } else if (body.type === 'at_timestamp' && body.timestamp > 0) {
      this.checkRange(body.timestamp);
      taken = this.recordings.some(
        event =>
          event.deviceId === id &&
          event.start <= body.timestamp &&
          event.end >= body.timestamp,
      )
        ? body.timestamp
        : undefined;
    } else {
      throw invalid();
    }
    const token = randomUUID();
    this.snapshots.set(token, taken);
    return {
      status: 303,
      headers: { location: `${baseUrl}/v1/download?security_token=${token}` },
    };
  }

  private download(token: string): FakeAnswer {
    if (!this.snapshots.has(token)) {
      throw new Refusal(403, 'REQUEST_FORBIDDEN');
    }
    const taken = this.snapshots.get(token);
    this.snapshots.delete(token);
    if (!taken) {
      throw new Refusal(416, 'MEDIA_NOT_FOUND');
    }
    return {
      headers: {
        'content-type': 'image/jpeg',
        'x-media-timestamp': `${Math.round(taken)}`,
        'x-media-origin': 'snapshot',
      },
      body: SNAPSHOT,
    };
  }

  private startLive(
    { id, online }: FakeDevice,
    { headers, text, baseUrl }: FakeRequest,
  ): FakeAnswer {
    if (
      headers['content-type'] !== 'application/sdp' ||
      !text.startsWith('v=0')
    ) {
      throw invalid();
    }
    if (!online) {
      throw new Refusal(503, 'DEVICE_OFFLINE');
    }
    const session = randomUUID();
    this.sessions.set(session, Date.now());
    return {
      status: 201,
      headers: {
        'content-type': 'application/sdp',
        location: `${baseUrl}/v1/devices/${id}/media/streaming/whep/sessions/${session}?location=fake`,
      },
      // A browser accepts it, but there is no video behind it, so it can't connect.
      body: text
        .replaceAll('a=recvonly', 'a=sendonly')
        .replaceAll('a=setup:actpass', 'a=setup:passive')
        .replaceAll(/a=candidate:.*\r\n/g, ''),
    };
  }

  private checkRange(start: number) {
    if (start < this.linkedAt) {
      throw new Refusal(403, 'TIME_RANGE_NOT_AUTHORIZED');
    }
  }
}
