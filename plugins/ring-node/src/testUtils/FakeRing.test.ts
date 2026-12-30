import { mockServices } from '@backstage/backend-test-utils';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import { buffer, text } from 'node:stream/consumers';
import { createRingService } from '../createRingService';
import { splitRecording } from '../splitRecording';
import { RingService } from '../types';
import { FakeRing, RunningFakeRing } from './FakeRing';
import { FAKE_RING } from './fixtures';

const tokenKey = 'k'.repeat(32);
const { doorbell, batteryCamera, wiredCamera, offlineCamera } = FAKE_RING;
const HEADERS = { 'user-agent': 'test', hardware_id: FAKE_RING.hardwareId };

/** Something that Ring calls. */
async function startReceiver() {
  const received: Array<{ path: string; body: string; signature: unknown }> =
    [];
  const server = createServer(async (request, response) => {
    received.push({
      path: request.url!,
      body: await text(request),
      signature: request.headers['x-signature'],
    });
    response.end();
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  return {
    received,
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => {
      server.closeAllConnections();
      return new Promise(done => server.close(done));
    },
  };
}

describe('FakeRing', () => {
  let receiver: Awaited<ReturnType<typeof startReceiver>>;
  let fake: FakeRing;
  let running: RunningFakeRing;
  let ring: RingService & { stop(): void };

  beforeEach(async () => {
    receiver = await startReceiver();
    fake = new FakeRing({ webhookUrl: `${receiver.url}/webhook`, pageSize: 3 });
    running = await fake.listen();
    const { clientId, clientSecret, hmacKey } = FAKE_RING;
    ring = createRingService({
      config: mockServices.rootConfig({
        data: {
          ring: {
            clientId,
            clientSecret,
            hmacKey,
            tokenKey,
            apiUrl: running.url,
          },
        },
      }),
      logger: mockServices.logger.mock(),
    });
    ring.useLinkStore(fake.createLinkStore(tokenKey));
  });

  afterEach(async () => {
    ring.stop();
    await running.close();
    await receiver.close();
  });

  const call = (path: string, init: RequestInit = {}) =>
    fetch(`${running.url}${path}`, {
      ...init,
      headers: {
        ...HEADERS,
        authorization: `Bearer ${FAKE_RING.accessToken}`,
      },
    });
  const refresh = (refreshToken: string) =>
    call('/oauth/token', {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: FAKE_RING.clientId,
        client_secret: FAKE_RING.clientSecret,
      }),
    });

  it('has a doorbell and cameras', async () => {
    expect(
      (await ring.listDevices()).map(d => [
        d.deviceId,
        d.type,
        d.online,
        d.hasBattery,
      ]),
    ).toEqual([
      [doorbell, 'doorbell', true, false],
      [batteryCamera, 'camera', true, true],
      [wiredCamera, 'camera', true, false],
      [offlineCamera, 'camera', false, true],
    ]);
  });

  it('has events with recordings, on pages', async () => {
    const all = [];
    let cursor: string | undefined;
    do {
      const page = await ring.listEvents(doorbell, { cursor });
      all.push(...page.events);
      cursor = page.nextCursor;
    } while (cursor);
    expect(all).toHaveLength(7);
    expect(new Set(all.map(({ id }) => id)).size).toBe(7);
    expect(new Set(all.map(({ kind }) => kind))).toEqual(
      new Set(['ding', 'motion', 'live']),
    );
    expect(await ring.listEvents(offlineCamera)).toEqual({ events: [] });

    const { stream, isPartial } = await ring.openRecording({
      deviceId: doorbell,
      start: new Date(all[0].start),
      end: new Date(all[0].end),
    });
    expect((await buffer(stream)).subarray(4, 8).toString()).toBe('ftyp');
    expect(isPartial).toBe(false);
  });

  it('has a long recording, in parts', async () => {
    const { events } = await ring.listEvents(wiredCamera);
    const { start, end } = events.at(-1)!;
    const parts = splitRecording(new Date(start), new Date(end));
    expect(parts).toHaveLength(2);
    for (const part of parts) {
      const recording = await ring.openRecording({
        deviceId: wiredCamera,
        ...part,
      });
      expect(recording.isPartial).toBe(false);
      recording.stream.destroy();
    }
  });

  it('can have no recording, or only some of it', async () => {
    const [event] = (await ring.listEvents(doorbell)).events;
    const open = () =>
      ring.openRecording({
        deviceId: doorbell,
        start: new Date(event.start),
        end: new Date(event.end),
      });
    fake.answerRecordings('not-ready', 'missing', 'partial');
    await expect(open()).rejects.toMatchObject({ name: 'RingNotReadyError' });
    await expect(open()).rejects.toMatchObject({ name: 'NotFoundError' });
    const recording = await open();
    expect(recording.isPartial).toBe(true);
    recording.stream.destroy();
  });

  it('has snapshots, except of an offline camera or from before the link', async () => {
    const snapshot = await ring.getSnapshot(wiredCamera);
    expect(snapshot.contentType).toBe('image/jpeg');
    expect(snapshot.data.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    const [{ start }] = (await ring.listEvents(doorbell)).events;
    const at = new Date(start);
    expect(await ring.getSnapshot(doorbell, { at })).toMatchObject({
      takenAt: at,
    });
    await expect(ring.getSnapshot(offlineCamera)).rejects.toThrow(
      /no recording/,
    );
    await expect(
      ring.getSnapshot(doorbell, { at: new Date(fake.linkedAt - 1) }),
    ).rejects.toThrow(/after the account was linked/);
  });

  it('answers live sessions', async () => {
    const { answer, sessionUrl } = await ring.startLive(
      wiredCamera,
      'v=0\r\na=recvonly\r\n',
    );
    expect(answer).toContain('a=sendonly');
    await ring.endLive(sessionUrl);
    await ring.endLive(sessionUrl);
    await expect(ring.startLive(offlineCamera, 'v=0')).rejects.toMatchObject({
      name: 'ServiceUnavailableError',
    });
  });

  it('takes each refresh token once', async () => {
    fake.expireAccessTokens();
    expect(await ring.listDevices()).toHaveLength(4);
    const again = await refresh(FAKE_RING.refreshToken);
    expect([again.status, await again.json()]).toEqual([
      400,
      { error: 'invalid_grant' },
    ]);
    expect(await ring.getLinkStatus()).toBe('linked');
  });

  it('refuses requests', async () => {
    fake.refuseRequests(1, { retryAfterSeconds: 7 });
    await expect(ring.listDevices()).rejects.toThrow(/in 7 seconds/);
  });

  it('sends signed webhooks, and has the recording later', async () => {
    await fake.trigger(doorbell, { type: 'ding', seconds: 0.05 });
    await fake.trigger(batteryCamera, {
      type: 'motion',
      detection: 'person',
      seconds: 60,
    });
    await fake.setOnline(wiredCamera, false);
    await fake.removeDevice(offlineCamera);
    for (const { body, signature } of receiver.received) {
      expect(signature).toBe(
        `sha256=${createHmac('sha256', FAKE_RING.hmacKey)
          .update(body)
          .digest('hex')}`,
      );
    }
    expect(
      receiver.received
        .map(({ body }) => JSON.parse(body).data)
        .map(({ type, attributes }) => [
          type,
          attributes.source,
          attributes.sub_type,
        ]),
    ).toEqual([
      ['button_press', doorbell, undefined],
      ['motion_detected', batteryCamera, 'human'],
      ['device_offline', wiredCamera, undefined],
      ['device_removed', offlineCamera, undefined],
    ]);
    expect(await ring.listDevices()).toHaveLength(3);

    await new Promise(done => setTimeout(done, 60));
    const [ding] = (await ring.listEvents(doorbell)).events;
    expect(ding.kind).toBe('ding');
    expect(Date.now() - Date.parse(ding.end)).toBeLessThan(5000);
    // It still goes on.
    expect((await ring.listEvents(batteryCamera)).events).toHaveLength(2);
    await expect(
      ring.openRecording({
        deviceId: batteryCamera,
        start: new Date(),
        end: new Date(Date.now() + 1000),
      }),
    ).rejects.toMatchObject({ name: 'RingNotReadyError' });
    await expect(fake.trigger(wiredCamera, { type: 'motion' })).rejects.toThrow(
      'can not',
    );
  });

  it('links an account, and unlinks it', async () => {
    const page = new URL(
      await fake.startLink({
        tokenUrl: `${receiver.url}/token`,
        linkUrl: `${receiver.url}/link`,
        codes: 2,
      }),
    );
    expect(receiver.received.map(({ path }) => path)).toEqual([
      '/token',
      '/token',
    ]);
    const sent = new URLSearchParams(receiver.received[1].body);
    expect(sent.get('client_id')).toBe(FAKE_RING.clientId);
    const exchange = () =>
      call('/oauth/token', {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: sent.get('code')!,
          client_id: FAKE_RING.clientId,
          client_secret: FAKE_RING.clientSecret,
        }),
      });
    expect(await (await exchange()).json()).toMatchObject({
      access_token: 'fake-access-token-2',
      refresh_token: 'fake-refresh-token-2',
    });
    expect((await exchange()).status).toBe(400);

    const me = await (await call('/v1/users/me')).json();
    const nonce = page.searchParams.get('nonce');
    expect(nonce).toBe(
      createHmac('sha256', FAKE_RING.hmacKey)
        .update(`${page.searchParams.get('time')}:${me.data.id}`)
        .digest('base64url'),
    );
    const integrate = async (method: string, body?: object) =>
      (
        await call('/v1/accounts/me/app-integrations', {
          method,
          body: body && JSON.stringify(body),
        })
      ).status;
    expect(await integrate('POST', { nonce: 'wrong' })).toBe(400);
    expect(await integrate('POST', { nonce })).toBe(200);
    expect(await integrate('PATCH', { status: 'completed' })).toBe(200);
    expect(await integrate('DELETE')).toBe(403);
    // Nothing from before the link can be seen any more.
    const history = await call(`/v1/history/devices/${doorbell}/events`);
    expect((await history.json()).data).toEqual([]);

    await fake.unlink();
    expect(receiver.received.map(({ body }) => body).join('')).toContain(
      'app_integration_removed',
    );
    await expect(ring.listDevices()).rejects.toMatchObject({
      name: 'RingLinkError',
      reason: 'expired',
    });
  });

  it('works under a path, with all that it links to', async () => {
    const { clientId, clientSecret, hmacKey } = FAKE_RING;
    const server = createServer((request, response) => {
      const baseUrl = '/fixtures/ring';
      if (!request.url!.startsWith(`${baseUrl}/`)) {
        response.writeHead(404).end();
        return;
      }
      // As Express does.
      const url = request.url!.slice(baseUrl.length);
      fake.handler(Object.assign(request, { url, baseUrl }), response);
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    const apiUrl = `http://127.0.0.1:${port}/fixtures/ring`;
    const mounted = createRingService({
      config: mockServices.rootConfig({
        data: { ring: { clientId, clientSecret, hmacKey, tokenKey, apiUrl } },
      }),
      logger: mockServices.logger.mock(),
    });
    try {
      mounted.useLinkStore(fake.createLinkStore(tokenKey));
      fake.expireAccessTokens();
      expect(await mounted.listDevices()).toHaveLength(4);
      const { nextCursor } = await mounted.listEvents(doorbell);
      expect(nextCursor).toBeDefined();
      await mounted.getSnapshot(doorbell);
      const { sessionUrl } = await mounted.startLive(doorbell, 'v=0');
      await mounted.endLive(sessionUrl);
    } finally {
      mounted.stop();
      server.closeAllConnections();
      await new Promise(done => server.close(done));
    }
  });

  it('wants the headers that Ring wants', async () => {
    const response = await fetch(`${running.url}/v1/devices`, {
      headers: { authorization: `Bearer ${FAKE_RING.accessToken}` },
    });
    expect(response.status).toBe(406);
  });
});
