import net from 'net';
import { inspect } from 'util';
import { issueCertificate } from './__testUtils__/certificates';
import { API_KEY, Handler, pageOf, TestServer } from './__testUtils__/server';
import { NetworkApi } from './NetworkApi';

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
  const api = new NetworkApi(
    {
      name: 'home',
      url: server.url,
      certificate: options.trust,
      apiKey: API_KEY,
    },
    { retryMs: 1 },
  );
  cleanup.push(
    () => api.close(),
    () => server.close(),
  );
  return { server, api };
}

const clients = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `c${i}`,
    name: `Client ${i}`,
  }));

describe('NetworkApi', () => {
  it('reads every page, with the API key', async () => {
    const keys = new Set();
    const { server, api } = await setup((url, request) => {
      keys.add(request.headers['x-api-key']);
      return pageOf(clients(450), url);
    });
    expect(await api.listClients('s1')).toHaveLength(450);
    expect(server.requests).toEqual([
      '/sites/s1/clients?offset=0&limit=200',
      '/sites/s1/clients?offset=200&limit=200',
      '/sites/s1/clients?offset=400&limit=200',
    ]);
    expect([...keys]).toEqual([API_KEY]);
  });

  it('reads an empty list', async () => {
    const { api } = await setup(url => pageOf([], url));
    expect(await api.listSites()).toEqual([]);
  });

  it('counts something that moved to the next page once', async () => {
    const { api } = await setup(url =>
      url.searchParams.get('offset') === '0'
        ? { body: { totalCount: 3, data: [{ id: 'a' }, { id: 'b' }] } }
        : { body: { totalCount: 3, data: [{ id: 'b' }] } },
    );
    expect(await api.listSites()).toEqual([{ id: 'a' }, { id: 'b' }]);
  });

  it('fails instead of giving part of a list', async () => {
    const { api } = await setup(url =>
      url.searchParams.get('offset') === '0'
        ? { body: { totalCount: 5, data: [{ id: 'a' }] } }
        : { body: { totalCount: 5, data: [] } },
    );
    await expect(api.listSites()).rejects.toThrow(/incomplete list/);
  });

  it('waits and tries again when there are too many requests', async () => {
    let refusals = 2;
    const { server, api } = await setup(url =>
      refusals-- > 0 ? { status: 429 } : pageOf(clients(1), url),
    );
    expect(await api.listClients('s1')).toHaveLength(1);
    expect(server.requests).toHaveLength(3);
  });

  it('gives up in the end', async () => {
    const { server, api } = await setup(() => ({
      status: 429,
      headers: { 'retry-after': '0' },
    }));
    await expect(api.listSites()).rejects.toMatchObject({
      name: 'ServiceUnavailableError',
      message: expect.stringContaining('too many requests'),
    });
    expect(server.requests).toHaveLength(4);
  });

  it.each([
    [401, {}, 'refused the API key'],
    [403, {}, 'refused the API key'],
    [404, {}, 'has no UniFi Network API'],
    [500, {}, 'status 500'],
    [302, '', 'status 302'],
    [200, '<html>', 'not what a UniFi console sends'],
    [200, {}, 'not what a UniFi console sends'],
  ])('explains status %s with %j', async (status, body, message) => {
    const { api } = await setup(() => ({ status, body }));
    const error = await api.listSites().catch(e => e);
    expect(error.name).toBe('ServiceUnavailableError');
    expect(error.message).toContain(message);
    expect(inspect(error, { depth: 10 })).not.toContain(API_KEY);
  });

  it('says when a site is gone', async () => {
    const { api } = await setup(() => ({ status: 404 }));
    await expect(api.listDevices('s1')).rejects.toMatchObject({
      name: 'NotFoundError',
    });
  });

  it('says when the console is offline', async () => {
    const { server, api } = await setup(() => ({}));
    await server.close();
    const error = await api.listSites().catch(e => e);
    expect(error.name).toBe('ServiceUnavailableError');
    expect(inspect(error, { depth: 10 })).not.toContain(API_KEY);
  });

  it('gives up on a console that does not answer', async () => {
    const realSetTimeout = global.setTimeout;
    const spy = jest
      .spyOn(global, 'setTimeout')
      .mockImplementation(((fn: () => void, ms?: number) =>
        realSetTimeout(fn, ms === 10_000 ? 50 : ms)) as any);
    cleanup.push(() => spy.mockRestore());
    const silent = net.createServer(() => {});
    await new Promise<void>(done => silent.listen(0, '127.0.0.1', done));
    const { port } = silent.address() as any;
    const api = new NetworkApi({
      name: 'home',
      url: `http://127.0.0.1:${port}`,
      apiKey: API_KEY,
    });
    cleanup.push(
      () => api.close(),
      () => silent.close(),
    );
    await expect(api.listSites()).rejects.toThrow(/'home': timed out/);
  });

  describe('over https', () => {
    const own = issueCertificate('unifi.local');
    const ok: Handler = url => pageOf(clients(1), url);

    it("trusts the console's own certificate, whatever name it has", async () => {
      const { api } = await setup(ok, { tls: own, trust: own.cert });
      expect(await api.listSites()).toHaveLength(1);
    });

    it('sends nothing to a console with another certificate', async () => {
      const other = issueCertificate('unifi.local');
      const { server, api } = await setup(ok, { tls: other, trust: own.cert });
      await expect(api.listSites()).rejects.toThrow(/not trusted/);
      expect(server.requests).toEqual([]);
    });

    it('sends nothing to a self-signed console when none is configured', async () => {
      const { server, api } = await setup(ok, { tls: own });
      await expect(api.listSites()).rejects.toThrow(/not trusted/);
      expect(server.requests).toEqual([]);
    });

    it('needs a certificate from a given CA to be for the host', async () => {
      const ca = issueCertificate('Home CA');
      const { server, api } = await setup(ok, {
        tls: issueCertificate('other.example.com', ca),
        trust: ca.cert,
      });
      await expect(api.listSites()).rejects.toThrow(/does not match/);
      expect(server.requests).toEqual([]);
    });
  });
});
