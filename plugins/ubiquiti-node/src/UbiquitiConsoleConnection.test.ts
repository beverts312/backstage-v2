import { inspect } from 'util';
import { issueCertificate } from './__testUtils__/certificates';
import { API_KEY, Handler, TestServer } from './__testUtils__/server';
import { UbiquitiConsoleConnection } from './UbiquitiConsoleConnection';

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0)) await fn();
});

async function setup(
  handler: Handler,
  options: {
    tls?: Parameters<typeof TestServer.start>[1];
    trust?: string;
  } = {},
) {
  const server = await TestServer.start(handler, options.tls);
  const connection = new UbiquitiConsoleConnection(
    {
      name: 'home',
      url: server.url,
      certificate: options.trust,
      apiKey: API_KEY,
    },
    { retryMs: 1 },
  );
  cleanup.push(
    () => connection.close(),
    () => server.close(),
  );
  return { server, connection };
}

/** Collects what a WebSocket receives. */
function handlers() {
  const messages: string[] = [];
  let closed: () => void;
  const whenClosed = new Promise<void>(resolve => {
    closed = resolve;
  });
  const onClose = jest.fn(() => closed());
  return {
    messages,
    whenClosed,
    onClose,
    onMessage: (message: string) => messages.push(message),
  };
}

const own = issueCertificate('unifi.local');
const other = issueCertificate('unifi.local');

describe('UbiquitiConsoleConnection', () => {
  it('says when something does not exist', async () => {
    const { connection } = await setup(() => ({ status: 404 }));
    for (const request of [
      connection.getJson('/x'),
      connection.getBinary('/x', { maxBytes: 10 }),
      connection.openWebSocket('/x', handlers()),
    ]) {
      await expect(request).rejects.toMatchObject({ name: 'NotFoundError' });
    }
  });

  it('gives the status of an error', async () => {
    const { connection } = await setup(() => ({ status: 500 }));
    await expect(connection.getJson('/x')).rejects.toMatchObject({
      name: 'ServiceUnavailableError',
      status: 500,
    });
  });

  it('asks nothing once it is closed', async () => {
    const { server, connection } = await setup(() => ({ body: {} }));
    connection.close();
    await expect(connection.getJson('/x')).rejects.toThrow(/was closed/);
    expect(server.requests).toEqual([]);
  });

  describe('getBinary', () => {
    const image: Handler = (_url, request) => ({
      headers: { 'content-type': request.headers.accept! },
      body: 'x'.repeat(1000),
    });

    it('gets an answer up to the limit', async () => {
      const { connection } = await setup(image);
      const { contentType, data } = await connection.getBinary('/x', {
        accept: 'image/jpeg',
        maxBytes: 1000,
      });
      expect(contentType).toBe('image/jpeg');
      expect(data).toHaveLength(1000);
    });

    it('refuses an answer over the limit', async () => {
      const { connection } = await setup(image);
      await expect(
        connection.getBinary('/x', { maxBytes: 999 }),
      ).rejects.toMatchObject({
        name: 'ServiceUnavailableError',
        message: expect.stringContaining('over 999 bytes'),
      });
    });
  });

  describe('openWebSocket', () => {
    it('receives messages over a trusted connection, with the API key', async () => {
      const keys: unknown[] = [];
      const { server, connection } = await setup(
        (_url, request) => {
          keys.push(request.headers['x-api-key']);
          return {};
        },
        { tls: own, trust: own.cert },
      );
      // Sent at once, so it can arrive together with the handshake.
      server.webSockets.on('connection', ws => {
        ws.send('one');
        ws.send('two');
        ws.close();
      });
      const received = handlers();
      await connection.openWebSocket('/events', received);
      await received.whenClosed;
      expect(received.messages).toEqual(['one', 'two']);
      expect(received.onClose).toHaveBeenCalledTimes(1);
      expect(keys).toEqual([API_KEY]);
      expect(server.requests).toEqual(['/events']);
    });

    it.each([
      ['another certificate than the given one', own.cert],
      ['a self-signed certificate when none is given', undefined],
    ])('sends nothing to a console with %s', async (_, trust) => {
      const { server, connection } = await setup(() => ({}), {
        tls: other,
        trust,
      });
      const error = await connection
        .openWebSocket('/events', handlers())
        .catch(e => e);
      expect(error.name).toBe('ServiceUnavailableError');
      expect(error.message).toContain('not trusted');
      expect(inspect(error, { depth: 10 })).not.toContain(API_KEY);
      expect(server.requests).toEqual([]);
    });

    it.each([401, 403])('explains a key refused with %s', async status => {
      const { connection } = await setup(() => ({ status }));
      const received = handlers();
      const error = await connection
        .openWebSocket('/events', received)
        .catch(e => e);
      expect(error.name).toBe('ServiceUnavailableError');
      expect(error.message).toContain('refused the API key');
      expect(inspect(error, { depth: 10 })).not.toContain(API_KEY);
      expect(received.onClose).not.toHaveBeenCalled();
    });

    it('tries again after a 429', async () => {
      let refusals = 2;
      const { server, connection } = await setup(() =>
        refusals-- > 0 ? { status: 429, headers: { 'retry-after': '0' } } : {},
      );
      await connection.openWebSocket('/events', handlers());
      expect(server.requests).toHaveLength(3);
    });

    it('says when the console is offline', async () => {
      const { server, connection } = await setup(() => ({}));
      await server.close();
      await expect(
        connection.openWebSocket('/events', handlers()),
      ).rejects.toMatchObject({ name: 'ServiceUnavailableError' });
    });

    it('notices a console that no longer answers', async () => {
      const realSetInterval = global.setInterval;
      const spy = jest
        .spyOn(global, 'setInterval')
        .mockImplementation(((fn: () => void, ms?: number) =>
          realSetInterval(fn, ms === 30_000 ? 20 : ms)) as any);
      cleanup.push(() => spy.mockRestore());
      const { server, connection } = await setup(() => ({}));
      server.webSockets.options.autoPong = false;
      const received = handlers();
      await connection.openWebSocket('/events', received);
      await received.whenClosed;
      expect(received.onClose).toHaveBeenCalledTimes(1);
    });

    it.each(['socket', 'connection'])(
      'does not report a close of the %s by this side',
      async what => {
        const { server, connection } = await setup(() => ({}));
        const received = handlers();
        const gone = new Promise(resolve =>
          server.webSockets.on('connection', ws => ws.on('close', resolve)),
        );
        const socket = await connection.openWebSocket('/events', received);
        (what === 'socket' ? socket : connection).close();
        await gone;
        expect(received.onClose).not.toHaveBeenCalled();
      },
    );
  });

  it('checks certificates even if Node.js is told not to', async () => {
    const before = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
    cleanup.push(() => {
      if (before === undefined) delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
      else process.env.NODE_TLS_REJECT_UNAUTHORIZED = before;
    });
    for (const trust of [own.cert, undefined]) {
      const { server, connection } = await setup(() => ({ body: {} }), {
        tls: other,
        trust,
      });
      await expect(connection.getJson('/x')).rejects.toThrow(/not trusted/);
      await expect(connection.openWebSocket('/x', handlers())).rejects.toThrow(
        /not trusted/,
      );
      expect(server.requests).toEqual([]);
    }
  });
});
