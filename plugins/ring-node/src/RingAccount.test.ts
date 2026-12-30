import { text } from 'node:stream/consumers';
import { json, StubRing } from './__testUtils__/StubRing';
import { MemoryLinkStore } from './testUtils/MemoryLinkStore';
import { RingConfig } from './config';
import { RingAccount } from './RingAccount';
import { RingClient } from './RingClient';

const SECRETS = ['access-', 'refresh-', 'client-secret', 'signed', 'cam.1'];
const VIDEO = 'POST /v1/devices/cam.1/media/video/download';
const IMAGE = 'POST /v1/devices/cam.1/media/image/download';
const LIVE = '/v1/devices/cam.1/media/streaming/whep/sessions';
const EVENTS = 'GET /v1/history/devices/cam.1/events';
const start = new Date('2026-12-30T10:00:00Z');
const end = new Date('2026-12-30T10:00:20Z');
const clip = { deviceId: 'cam.1', start, end };

describe('RingAccount', () => {
  let ring: StubRing;
  let url: string;
  let account: RingAccount;
  let stopping: AbortController;
  const linkedAt = Date.now() - 3600_000;

  beforeEach(async () => {
    ring = new StubRing();
    url = await ring.start();
    stopping = new AbortController();
    const config: RingConfig = {
      clientId: 'client',
      clientSecret: 'client-secret',
      hmacKey: 'hmac',
      tokenKey: 'k'.repeat(32),
      apiUrl: url,
    };
    const client = new RingClient(config, stopping.signal);
    const { links } = client;
    links.useStore(new MemoryLinkStore());
    await links.set({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresAt: Date.now() + 3600_000,
      accountId: 'account',
      hardwareId: 'hardware',
      linkedAt,
      refreshedAt: Date.now(),
    });
    account = new RingAccount(client);
  });

  afterEach(() => ring.stop());

  const failure = async (promise: Promise<unknown>) => {
    const error = await promise.then(
      () => {
        throw new Error('It did not fail');
      },
      e => e as Error,
    );
    for (const secret of [...SECRETS, url]) {
      expect(`${error.stack} ${JSON.stringify(error)}`).not.toContain(secret);
    }
    return error;
  };

  it('lists doorbells and cameras, on every page', async () => {
    const device = (id: string, name?: string) => ({
      type: 'devices',
      id,
      attributes: { name },
      relationships: {
        status: { data: { type: 'device-status', id } },
        capabilities: { data: { type: 'device-capabilities', id } },
      },
    });
    const about = (id: string, status: object, capabilities: object) => [
      { type: 'device-status', id, attributes: status },
      { type: 'device-capabilities', id, attributes: capabilities },
    ];
    ring.routes['GET /v1/devices'] = (request, response) =>
      (request.path.includes('page')
        ? json({
            data: [device('bell', 'Front door'), device('chime', 'Chime')],
            included: [
              ...about(
                'bell',
                { online: true, reported_at: '2026-12-30T10:00:00Z' },
                {
                  video: {},
                  button_press: { supported: true },
                  battery_status: { supported: true },
                },
              ),
              ...about('chime', { online: true }, {}),
            ],
          })
        : json({
            data: [device('cam.1')],
            included: about(
              'cam.1',
              { online: false, reported_at: null },
              { video: {} },
            ),
            links: { next: '/v1/devices?include=status,capabilities&page=2' },
          }))(request, response);

    expect(await account.listDevices()).toEqual([
      {
        type: 'camera',
        deviceId: 'cam.1',
        name: 'Ring device',
        online: false,
        hasBattery: false,
      },
      {
        type: 'doorbell',
        deviceId: 'bell',
        name: 'Front door',
        online: true,
        lastSeenAt: '2026-12-30T10:00:00.000Z',
        hasBattery: true,
      },
    ]);
    expect(ring.requests[0].headers).toMatchObject({
      'user-agent': 'BackstageRing/1.0',
      hardware_id: 'hardware',
    });
  });

  it('lists events by kind, and page by page', async () => {
    const event = (id: string, type: string, preroll: number | null) => ({
      id,
      attributes: {
        event_type: type,
        start: start.getTime(),
        end: end.getTime(),
        preroll_offset: preroll,
      },
    });
    ring.routes[EVENTS] = json({
      data: [
        event('1', 'motion', 0),
        event('2', 'on_demand', null),
        event('3', 'new_kind', null),
      ],
      links: {
        next: '/v1/history/devices/cam.1/events?page[key]=2026-12-30T10',
      },
    });
    const times = { start: start.toISOString(), end: end.toISOString() };
    expect(
      await account.listEvents('cam.1', {
        kinds: ['motion', 'live'],
        cursor: 'later',
      }),
    ).toEqual({
      events: [
        { id: '1', deviceId: 'cam.1', kind: 'motion', ...times, prerollMs: 0 },
        { id: '2', deviceId: 'cam.1', kind: 'live', ...times },
      ],
      nextCursor: '2026-12-30T10',
    });
    const query = new URL(ring.requests[0].path, url).searchParams;
    expect(query.get('page[key]')).toBe('later');

    expect(await account.listEvents('cam.1', { kinds: ['ding'] })).toEqual({
      events: [],
      nextCursor: '2026-12-30T10',
    });

    ring.routes[EVENTS] = json({ data: [], links: { next: '/x?page[key]=1' } });
    expect(await account.listEvents('cam.1')).toEqual({ events: [] });
  });

  it('streams a recording from where Ring sends it, without the token', async () => {
    const files = new StubRing();
    const filesUrl = await files.start();
    // Another port is another origin, but http is only for the same one.
    ring.routes[VIDEO] = (_, response) =>
      response.writeHead(303, { location: `${filesUrl}/signed` }).end();
    expect(await failure(account.openRecording(clip))).toMatchObject({
      name: 'ServiceUnavailableError',
    });
    expect(files.requests).toEqual([]);
    await files.stop();

    ring.routes[VIDEO] = (_, response) =>
      response.writeHead(303, { location: '/signed' }).end();
    ring.routes['GET /signed'] = (_, response) => {
      response.writeHead(206, { 'content-type': 'video/mp4' });
      response.write('first ');
      response.end('second');
    };
    const { stream, ...rest } = await account.openRecording({
      ...clip,
      audio: true,
    });
    expect(rest).toEqual({ isPartial: true });
    expect(await text(stream)).toBe('first second');
    expect(JSON.parse(ring.requests[0].body)).toMatchObject({
      timestamp: start.getTime(),
      duration: 20_000,
    });
    expect(JSON.parse(ring.requests.at(-2)!.body)).toMatchObject({
      audio_options: { audio_enabled: true },
    });
  });

  it('gives the size, and fails if the recording breaks off', async () => {
    ring.routes[VIDEO] = (_, response) => {
      response.writeHead(200, {
        'content-type': 'video/mp4',
        'content-length': '100',
      });
      response.write('some', () => response.destroy());
    };
    const { stream, size, isPartial } = await account.openRecording(clip);
    expect({ size, isPartial }).toEqual({ size: 100, isPartial: false });
    expect((await failure(text(stream))).message).toMatch(/recording/);
  });

  it('ends the request of a recording that nobody reads', async () => {
    const closed = new Promise<void>(resolve => {
      ring.routes[VIDEO] = (_, response) => {
        response.on('close', resolve);
        response.writeHead(200, { 'content-type': 'video/mp4' });
        response.write('some');
      };
    });
    (await account.openRecording(clip)).stream.destroy();
    await expect(closed).resolves.toBeUndefined();
  });

  it('refuses a recording of over 15 minutes', async () => {
    const long = new Date(start.getTime() + 15 * 60_000 + 1);
    for (const wrong of [long, start, new Date(NaN)]) {
      await expect(
        account.openRecording({ ...clip, end: wrong }),
      ).rejects.toMatchObject({ name: 'InputError' });
    }
    expect(ring.requests).toEqual([]);
  });

  it('gets a snapshot from after the link', async () => {
    ring.routes[IMAGE] = (_, response) =>
      response
        .writeHead(200, {
          'content-type': 'image/jpeg',
          'x-media-timestamp': `${start.getTime()}`,
        })
        .end('jpeg');
    expect(await account.getSnapshot('cam.1')).toEqual({
      data: Buffer.from('jpeg'),
      contentType: 'image/jpeg',
      takenAt: start,
    });
    expect(JSON.parse(ring.requests[0].body)).toMatchObject({
      type: 'latest_in_range',
      start_timestamp: linkedAt,
    });
    await account.getSnapshot('cam.1', { at: end });
    expect(JSON.parse(ring.requests[1].body)).toMatchObject({
      type: 'at_timestamp',
      timestamp: end.getTime(),
    });
  });

  it('starts and ends live video', async () => {
    ring.routes[`POST ${LIVE}`] = (_, response) =>
      response
        .writeHead(201, { location: `${url}${LIVE}/1?location=x` })
        .end('answer');
    ring.routes[`DELETE ${LIVE}/1`] = json({});
    const { answer, sessionUrl } = await account.startLive('cam.1', 'offer');
    expect(answer).toBe('answer');
    expect(ring.requests[0]).toMatchObject({
      body: 'offer',
      headers: { 'content-type': 'application/sdp' },
    });
    await account.endLive(sessionUrl);
    expect(ring.requests[1].path).toBe(`${LIVE}/1?location=x`);
    // It ended by itself.
    await account.endLive(`${url}${LIVE}/2`);
    await failure(account.endLive('https://elsewhere.example/v1/session'));
  });

  it('signs in again when Ring refuses the token, but only once', async () => {
    ring.tokens.access = 'access-other';
    ring.routes['GET /v1/devices'] = json({ data: [] });
    expect(await account.listDevices()).toEqual([]);
    expect(ring.refreshes).toBe(1);

    ring.routes['GET /v1/devices'] = json({}, 401);
    expect((await failure(account.listDevices())).message).toMatch(/sign-in/);
    expect(ring.refreshes).toBe(2);
  });

  it.each([
    [404, 'NOT_FOUND', 'NotFoundError'],
    [416, 'MEDIA_NOT_FOUND', 'NotFoundError'],
    [403, 'TIME_RANGE_NOT_AUTHORIZED', 'NotFoundError'],
    [425, 'RECORDING_NOT_READY', 'RingNotReadyError'],
    [500, 'INTERNAL', 'ServiceUnavailableError'],
    [403, 'cam.1 signed', 'ServiceUnavailableError'],
  ])('tells a %s with %s apart', async (status, code, name) => {
    ring.routes[VIDEO] = json(
      { errors: [{ code, detail: 'cam.1 access-1 signed' }] },
      status,
    );
    expect(await failure(account.openRecording(clip))).toMatchObject({ name });
  });

  it('waits as long as Ring says after too many requests', async () => {
    ring.routes['GET /v1/devices'] = json({}, 429, { 'retry-after': '60' });
    expect(await failure(account.listDevices())).toMatchObject({
      name: 'RingRateLimitError',
      message: 'Too many requests for Ring. Try again in 60 seconds.',
    });
    expect(await failure(account.listEvents('cam.1'))).toMatchObject({
      name: 'RingRateLimitError',
    });
    expect(ring.requests).toHaveLength(1);
  });

  it('tells an expired link from a wrong app', async () => {
    ring.tokens = { access: 'x', refresh: 'x' };
    ring.onRefresh = json({ error: 'invalid_client' }, 401);
    expect((await failure(account.listDevices())).message).toMatch(
      /ring\.clientSecret/,
    );
    ring.onRefresh = undefined;
    expect(await failure(account.listDevices())).toMatchObject({
      name: 'RingLinkError',
      reason: 'expired',
    });
  });

  it('refuses answers that are not from Ring', async () => {
    ring.routes['GET /v1/devices'] = json({ hello: 'signed' });
    const notRing = /not what Ring sends/;
    expect((await failure(account.listDevices())).message).toMatch(notRing);
    ring.routes['GET /v1/devices'] = (_, response) => response.end('<html>');
    expect((await failure(account.listDevices())).message).toMatch(notRing);
    ring.routes[IMAGE] = json({});
    expect((await failure(account.getSnapshot('cam.1'))).message).toMatch(
      notRing,
    );
  });

  it('stops', async () => {
    ring.routes['GET /v1/devices'] = () => stopping.abort();
    expect((await failure(account.listDevices())).message).toMatch(/stopped/);
  });
});
