import { InputError, ServiceUnavailableError } from '@backstage/errors';
import {
  RingDevice,
  RingEventKind,
} from '@beverts312/backstage-plugin-ring-common';
import { Readable } from 'node:stream';
import { ReadableStream } from 'node:stream/web';
import { unavailable } from './errors';
import { toDevices, toEvents } from './mapping';
import { NOT_RING, readBody, RingClient } from './RingClient';
import { MAX_RECORDING_MS } from './splitRecording';
import {
  RingEventPage,
  RingLiveSession,
  RingRecording,
  RingRecordingRequest,
  RingSnapshot,
} from './types';

const DAY_MS = 24 * 3600_000;
const IDLE_TIMEOUT_MS = 60_000;
const MAX_PAGES = 20;

const devicePath = (deviceId: string) =>
  `/v1/devices/${encodeURIComponent(deviceId)}`;

/** The bytes of an answer. Fails if none come for a minute, or the last ones don't. */
async function* read(
  body: ReadableStream<Uint8Array>,
  size: number | undefined,
): AsyncGenerator<Uint8Array> {
  const reader = body.getReader();
  let total = 0;
  try {
    for (;;) {
      let timer: NodeJS.Timeout | undefined;
      const idle = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(unavailable('the recording stopped coming')),
          IDLE_TIMEOUT_MS,
        );
      });
      const { done, value } = await Promise.race([
        reader.read().catch(() => {
          throw unavailable('the connection failed during the recording');
        }),
        idle,
      ]).finally(() => clearTimeout(timer));
      if (done) {
        break;
      }
      total += value.length;
      yield value;
    }
    if (size !== undefined && total !== size) {
      throw unavailable('the recording is not complete');
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

/** What can be asked of the linked account. */
export class RingAccount {
  constructor(private readonly client: RingClient) {}

  async listDevices(): Promise<RingDevice[]> {
    const devices: RingDevice[] = [];
    let next = '/v1/devices?include=status,capabilities';
    for (let i = 0; next && i < MAX_PAGES; i++) {
      const body = await this.getList(next);
      devices.push(...toDevices(body));
      next = body.links?.next && this.client.apiUrl(body.links.next);
    }
    return devices;
  }

  async listEvents(
    deviceId: string,
    options: { kinds?: RingEventKind[]; cursor?: string } = {},
  ): Promise<RingEventPage> {
    const { kinds, cursor } = options;
    const query = new URLSearchParams();
    if (cursor) {
      query.set('page[key]', cursor);
    }
    const body = await this.getList(
      `/v1/history${devicePath(deviceId).slice('/v1'.length)}/events?${query}`,
    );
    const next = body.links?.next && URL.parse(body.links.next, 'https://ring');
    const nextCursor = next && next.searchParams.get('page[key]');
    return {
      // Ring has a filter for this, but it was seen to be ignored (#513).
      events: toEvents(body, deviceId).filter(
        ({ kind }) => !kinds || kinds.includes(kind),
      ),
      // Ring also has a next page after an empty one, which never ends.
      ...(body.data.length && nextCursor && nextCursor !== cursor
        ? { nextCursor }
        : {}),
    };
  }

  async openRecording(request: RingRecordingRequest): Promise<RingRecording> {
    const { deviceId, start, end, audio = false } = request;
    const duration = end.getTime() - start.getTime();
    if (!(duration > 0 && duration <= MAX_RECORDING_MS)) {
      throw new InputError('A recording has to be at most 15 minutes long');
    }
    const response = await this.client.call(
      `${devicePath(deviceId)}/media/video/download`,
      {
        method: 'POST',
        json: {
          timestamp: start.getTime(),
          duration,
          // What browsers play.
          video_options: { codec: 'avc' },
          audio_options: { audio_enabled: audio },
        },
      },
    );
    const type = response.headers.get('content-type') ?? '';
    if (!response.body || !type.startsWith('video/mp4')) {
      await response.body?.cancel();
      throw unavailable(NOT_RING);
    }
    const length = Number(response.headers.get('content-length') || NaN);
    const size = length > 0 ? length : undefined;
    const body = response.body as ReadableStream<Uint8Array>;
    const stream = Readable.from(read(body, size), { objectMode: false });
    // If it was never read, `read` didn't start, so can't end the request.
    stream.once('close', () => body.cancel().catch(() => {}));
    return {
      stream,
      ...(size && { size }),
      isPartial: response.status === 206,
    };
  }

  async getSnapshot(
    deviceId: string,
    { at }: { at?: Date } = {},
  ): Promise<RingSnapshot> {
    const { linkedAt } = await this.client.links.get();
    const now = Date.now();
    const response = await this.client.call(
      `${devicePath(deviceId)}/media/image/download`,
      {
        method: 'POST',
        json: {
          ...(at
            ? { type: 'at_timestamp', timestamp: at.getTime() }
            : {
                type: 'latest_in_range',
                // Ring refuses all of it if it starts before the link.
                start_timestamp: Math.max(linkedAt, now - DAY_MS + 60_000),
                end_timestamp: now,
              }),
          image_options: { format: 'jpeg' },
        },
      },
    );
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.startsWith('image/')) {
      await response.body?.cancel();
      throw unavailable(NOT_RING);
    }
    const taken = Number(response.headers.get('x-media-timestamp') || NaN);
    return {
      data: await readBody(response),
      contentType,
      ...(taken > 0 && { takenAt: new Date(taken) }),
    };
  }

  async startLive(deviceId: string, offer: string): Promise<RingLiveSession> {
    const response = await this.client.call(
      `${devicePath(deviceId)}/media/streaming/whep/sessions`,
      { method: 'POST', sdp: offer, allow: [503] },
    );
    if (response.status === 503) {
      await response.body?.cancel();
      throw new ServiceUnavailableError('The device is offline');
    }
    return {
      sessionUrl: this.client.apiUrl(response.headers.get('location')),
      answer: (await readBody(response)).toString('utf8'),
    };
  }

  async endLive(sessionUrl: string): Promise<void> {
    const response = await this.client.call(this.client.apiUrl(sessionUrl), {
      method: 'DELETE',
      allow: [404, 410],
    });
    await response.body?.cancel();
  }

  private async getList(path: string): Promise<any> {
    const body = await this.client.getJson(path);
    if (!Array.isArray(body.data)) {
      throw unavailable(NOT_RING);
    }
    return body;
  }
}
