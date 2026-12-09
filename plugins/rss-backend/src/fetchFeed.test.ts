import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { createFeedFetcher, isPublicAddress } from './fetchFeed';

describe('isPublicAddress', () => {
  it.each(['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])(
    'allows %s',
    address => {
      expect(isPublicAddress(address)).toBe(true);
    },
  );

  it.each([
    '127.0.0.1',
    '10.0.0.1',
    '172.16.5.4',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    'fe80::1',
    'fc00::1',
    '::ffff:127.0.0.1',
    '::ffff:10.0.0.1',
    'not-an-ip',
  ])('refuses %s', address => {
    expect(isPublicAddress(address)).toBe(false);
  });
});

describe('createFeedFetcher', () => {
  let server: Server;
  let base: string;
  let handler: (
    req: { url?: string },
    res: import('node:http').ServerResponse,
  ) => void;

  beforeAll(async () => {
    server = createServer((req, res) => handler(req, res));
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise(resolve => server.close(resolve)));

  const xml = (res: import('node:http').ServerResponse, body = '<rss/>') => {
    res.setHeader('content-type', 'application/rss+xml');
    res.end(body);
  };

  it('refuses loopback addresses by default', async () => {
    handler = (_req, res) => xml(res);
    await expect(createFeedFetcher()(`${base}/feed`)).rejects.toThrow(
      /non-public/,
    );
  });

  it('refuses localhost, which resolves to loopback', async () => {
    handler = (_req, res) => xml(res);
    const port = new URL(base).port;
    await expect(
      createFeedFetcher()(`http://localhost:${port}/feed`),
    ).rejects.toThrow();
  });

  it('refuses other protocols', async () => {
    await expect(createFeedFetcher()('file:///etc/passwd')).rejects.toThrow(
      /protocol/,
    );
  });

  it('fetches when private networks are allowed', async () => {
    handler = (_req, res) => xml(res, '<rss>ok</rss>');
    await expect(
      createFeedFetcher({ allowPrivateNetworks: true })(`${base}/feed`),
    ).resolves.toBe('<rss>ok</rss>');
  });

  it('follows relative redirects up to the limit', async () => {
    handler = (req, res) => {
      if (req.url === '/final') {
        xml(res, '<rss>final</rss>');
        return;
      }
      res.statusCode = 302;
      res.setHeader('location', req.url === '/a' ? '/b' : '/final');
      res.end();
    };
    const fetchFeed = createFeedFetcher({ allowPrivateNetworks: true });
    await expect(fetchFeed(`${base}/a`)).resolves.toBe('<rss>final</rss>');

    handler = (_req, res) => {
      res.statusCode = 302;
      res.setHeader('location', '/loop');
      res.end();
    };
    await expect(fetchFeed(`${base}/loop`)).rejects.toThrow(
      /Too many redirects/,
    );
  });

  it('rejects error statuses and unexpected content types', async () => {
    const fetchFeed = createFeedFetcher({ allowPrivateNetworks: true });
    handler = (_req, res) => {
      res.statusCode = 500;
      res.end();
    };
    await expect(fetchFeed(`${base}/x`)).rejects.toThrow(/HTTP 500/);

    handler = (_req, res) => {
      res.setHeader('content-type', 'text/html');
      res.end('<html/>');
    };
    await expect(fetchFeed(`${base}/x`)).rejects.toThrow(/content type/);
  });

  it('stops reading past the size limit', async () => {
    handler = (_req, res) => xml(res, 'x'.repeat(5000));
    await expect(
      createFeedFetcher({ allowPrivateNetworks: true, maxBytes: 1000 })(
        `${base}/x`,
      ),
    ).rejects.toThrow(/larger than/);
  });

  it('times out slow responses', async () => {
    handler = () => {
      // never responds
    };
    await expect(
      createFeedFetcher({ allowPrivateNetworks: true, timeoutMs: 200 })(
        `${base}/x`,
      ),
    ).rejects.toThrow();
  });
});
