import {
  CloudProvider,
  DiscoveredResource,
  discoverResources,
  parseImportConfig,
  planImport,
} from '@beverts312/backstage-plugin-cloud-resources-import';
import { CloudflareApiError } from './client';
import { createCloudflareProvider } from './provider';

const ACCOUNT = 'acc1';

type Route = (url: URL) => {
  status?: number;
  body: unknown;
  headers?: Record<string, string>;
};

const ok = (result: unknown, result_info?: unknown) => ({
  body: {
    success: true,
    errors: [],
    result,
    ...(result_info ? { result_info } : {}),
  },
});

/** Pages of results by page number, as Cloudflare's page pagination returns them. */
const paged =
  (pages: unknown[][]): Route =>
  url => {
    const page = Number(url.searchParams.get('page') ?? '1');
    return ok(pages[page - 1] ?? [], { page, total_pages: pages.length });
  };

function fakeCloudflare(routes: Record<string, Route>) {
  const requests: URL[] = [];
  const fetchFn = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    requests.push(url);
    expect(new Headers(init?.headers).get('authorization')).toBe(
      'Bearer test-token',
    );
    const route = routes[url.pathname.replace('/client/v4', '')];
    if (!route) {
      return new Response(
        JSON.stringify({
          success: false,
          errors: [{ code: 7003, message: 'No route' }],
        }),
        { status: 404 },
      );
    }
    const { status = 200, body, headers } = route(url);
    return new Response(JSON.stringify(body), { status, headers });
  }) as typeof fetch;
  return { fetchFn, requests };
}

const standardRoutes = (): Record<string, Route> => ({
  '/accounts': paged([[{ id: ACCOUNT, name: "Ops Team's Account" }]]),
  [`/accounts/${ACCOUNT}`]: () =>
    ok({ id: ACCOUNT, name: "Ops Team's Account" }),
  '/zones': paged([
    [
      {
        id: 'z1',
        name: 'example.com',
        name_servers: ['b.ns.cloudflare.com', 'a.ns.cloudflare.com'],
      },
    ],
    [{ id: 'z2', name: 'example.org' }],
  ]),
  [`/accounts/${ACCOUNT}/r2/buckets`]: url =>
    url.searchParams.get('cursor') === 'next'
      ? ok({ buckets: [{ name: 'logs' }] }, { per_page: 50 })
      : ok(
          { buckets: [{ name: 'assets', location: 'ENAM' }] },
          { cursor: 'next', per_page: 50 },
        ),
  [`/accounts/${ACCOUNT}/d1/database`]: paged([
    [{ uuid: 'd1-uuid', name: 'orders' }],
  ]),
  [`/accounts/${ACCOUNT}/queues`]: paged([
    [
      {
        queue_id: 'q-orders',
        queue_name: 'orders',
        consumers: [
          {
            script: 'orders-worker',
            type: 'worker',
            settings: {},
            dead_letter_queue: 'orders-dlq',
          },
        ],
      },
      { queue_id: 'q-dlq', queue_name: 'orders-dlq', consumers: [] },
      {
        queue_id: 'q-pull',
        queue_name: 'pulled',
        consumers: [{ type: 'http_pull' }],
      },
    ],
  ]),
  [`/accounts/${ACCOUNT}/workers/scripts`]: paged([
    [{ id: 'orders-worker' }, { id: 'site' }],
  ]),
  '/zones/z1/rulesets': paged([
    [
      {
        id: 'managed',
        kind: 'managed',
        phase: 'http_request_firewall_managed',
      },
      { id: 'waf1', kind: 'zone', phase: 'http_request_firewall_custom' },
      { id: 'rate', kind: 'zone', phase: 'http_ratelimit' },
    ],
  ]),
  '/zones/z1/rulesets/waf1': () =>
    ok({
      id: 'waf1',
      rules: [
        { action: 'skip', expression: 'ip.src eq 192.0.2.1' },
        {
          action: 'managed_challenge',
          description: 'Bots',
          expression: 'cf.client.bot',
        },
        {
          action: 'block',
          description: 'No admin',
          expression: 'http.request.uri.path eq "/admin"',
        },
        { action: 'block', description: 'Off', enabled: false },
      ],
    }),
  '/zones/z2/rulesets': paged([[]]),
});

const logger = { info: jest.fn(), warn: jest.fn() };
const allTypes = [
  'account',
  'dns-zone',
  'bucket',
  'database',
  'queue',
  'function',
] as const;

async function discoverAll(
  provider: CloudProvider,
  types: readonly string[] = allTypes,
): Promise<DiscoveredResource[]> {
  const source = { vendor: 'cloudflare' };
  const ctx = { logger, types: [...types] as any };
  const found: DiscoveredResource[] = [];
  for (const scope of await provider.scopes(source, ctx)) {
    for await (const resource of provider.discover(source, scope, ctx)) {
      found.push(resource);
    }
  }
  return found;
}

describe('createCloudflareProvider', () => {
  beforeEach(() => jest.clearAllMocks());

  it('discovers every type, following both kinds of pagination', async () => {
    const { fetchFn } = fakeCloudflare(standardRoutes());
    const provider = createCloudflareProvider({
      apiToken: 'test-token',
      fetch: fetchFn,
    });
    const account = {
      vendor: 'cloudflare',
      accountAlias: 'ops-team-s-account',
      account: { externalId: ACCOUNT },
    };

    expect(await discoverAll(provider)).toEqual([
      {
        vendor: 'cloudflare',
        type: 'account',
        externalId: ACCOUNT,
        name: "Ops Team's Account",
        spec: { accountId: ACCOUNT },
      },
      {
        ...account,
        type: 'dns-zone',
        externalId: 'z1',
        name: 'example.com',
        spec: {
          domain: 'example.com',
          visibility: 'public',
          nameservers: ['a.ns.cloudflare.com', 'b.ns.cloudflare.com'],
        },
      },
      {
        ...account,
        type: 'dns-zone',
        externalId: 'z2',
        name: 'example.org',
        spec: { domain: 'example.org', visibility: 'public' },
      },
      {
        ...account,
        type: 'bucket',
        externalId: 'acc1/r2/assets',
        name: 'assets',
        region: 'enam',
      },
      { ...account, type: 'bucket', externalId: 'acc1/r2/logs', name: 'logs' },
      {
        ...account,
        type: 'database',
        externalId: 'd1-uuid',
        name: 'orders',
        spec: { engine: 'sqlite' },
      },
      {
        ...account,
        type: 'queue',
        externalId: 'q-orders',
        name: 'orders',
        references: { deadLetterQueue: { externalId: 'q-dlq' } },
      },
      { ...account, type: 'queue', externalId: 'q-dlq', name: 'orders-dlq' },
      { ...account, type: 'queue', externalId: 'q-pull', name: 'pulled' },
      {
        ...account,
        type: 'function',
        externalId: 'acc1/workers/orders-worker',
        name: 'orders-worker',
        references: { triggers: [{ externalId: 'q-orders' }] },
      },
      {
        ...account,
        type: 'function',
        externalId: 'acc1/workers/site',
        name: 'site',
      },
    ]);
  });

  it('only calls the APIs of the types asked for', async () => {
    const { fetchFn, requests } = fakeCloudflare(standardRoutes());
    const provider = createCloudflareProvider({
      apiToken: 'test-token',
      fetch: fetchFn,
    });
    const found = await discoverAll(provider, ['dns-zone']);
    expect(new Set(found.map(r => r.type))).toEqual(new Set(['dns-zone']));
    expect(requests.map(r => r.pathname.replace('/client/v4', ''))).toEqual([
      '/accounts',
      `/accounts/${ACCOUNT}`,
      '/zones',
      '/zones',
    ]);
    expect(requests[2].searchParams.get('account.id')).toBe(ACCOUNT);
  });

  it('imports the custom WAF rules of each zone, in a fixed order', async () => {
    const { fetchFn } = fakeCloudflare(standardRoutes());
    const provider = createCloudflareProvider({
      apiToken: 'test-token',
      fetch: fetchFn,
    });
    expect(await discoverAll(provider, ['firewall'])).toEqual([
      {
        vendor: 'cloudflare',
        accountAlias: 'ops-team-s-account',
        account: { externalId: ACCOUNT },
        type: 'firewall',
        externalId: 'waf1',
        name: 'example.com waf',
        spec: {
          rules: [
            {
              direction: 'ingress',
              action: 'allow',
              description: 'skip if ip.src eq 192.0.2.1',
            },
            {
              direction: 'ingress',
              action: 'deny',
              description:
                'No admin: block if http.request.uri.path eq "/admin"',
            },
            {
              direction: 'ingress',
              description: 'Bots: managed_challenge if cf.client.bot',
            },
          ],
        },
        references: { appliesTo: [{ externalId: 'z1' }] },
      },
    ]);
  });

  it('imports the DNS records of each zone when asked to', async () => {
    const { fetchFn, requests } = fakeCloudflare({
      ...standardRoutes(),
      '/zones/z1/dns_records': paged([
        [
          {
            id: 'r1',
            name: 'www.example.com',
            type: 'CNAME',
            content: 'd1.cloudfront.net',
            ttl: 1,
            proxied: true,
            tags: ['team:web', 'temporary'],
          },
          {
            id: 'r2',
            name: 'example.com',
            type: 'MX',
            content: 'mx2.example.net',
            priority: 20,
            ttl: 300,
            proxied: false,
          },
        ],
        [
          {
            id: 'r3',
            name: 'example.com',
            type: 'MX',
            content: 'mx1.example.net',
            priority: 10,
            ttl: 300,
            proxied: false,
          },
          {
            id: 'r4',
            name: '_sip._tcp.example.com',
            type: 'SRV',
            content: '5 5060 sip.example.net',
            priority: 10,
            data: {
              priority: 10,
              weight: 5,
              port: 5060,
              target: 'sip.example.net',
            },
            ttl: 1,
          },
        ],
      ]),
      '/zones/z2/dns_records': paged([[]]),
    });
    const provider = createCloudflareProvider({
      apiToken: 'test-token',
      fetch: fetchFn,
    });
    const base = {
      vendor: 'cloudflare',
      accountAlias: 'ops-team-s-account',
      account: { externalId: ACCOUNT },
      type: 'dns-record',
      references: { dnsZone: { externalId: 'z1' } },
    };
    expect(await discoverAll(provider, ['dns-record'])).toEqual([
      {
        ...base,
        externalId: 'z1/dns/www.example.com/CNAME',
        name: 'www.example.com CNAME',
        spec: {
          domain: 'www.example.com',
          recordType: 'CNAME',
          values: ['d1.cloudfront.net'],
          proxied: true,
        },
        tags: { team: 'web', temporary: '' },
      },
      {
        ...base,
        externalId: 'z1/dns/example.com/MX',
        name: 'example.com MX',
        spec: {
          domain: 'example.com',
          recordType: 'MX',
          values: ['10 mx1.example.net', '20 mx2.example.net'],
          ttl: 300,
        },
      },
      {
        ...base,
        externalId: 'z1/dns/_sip._tcp.example.com/SRV',
        name: '_sip._tcp.example.com SRV',
        spec: {
          domain: '_sip._tcp.example.com',
          recordType: 'SRV',
          values: ['10 5 5060 sip.example.net'],
        },
      },
    ]);
    expect(requests.map(r => r.pathname)).toContain(
      '/client/v4/zones/z2/dns_records',
    );
  });

  it('uses the configured accounts and aliases', async () => {
    const { fetchFn, requests } = fakeCloudflare(standardRoutes());
    const provider = createCloudflareProvider({
      apiToken: 'test-token',
      fetch: fetchFn,
    });
    const source = {
      vendor: 'cloudflare',
      accounts: [{ id: ACCOUNT, alias: 'Ops' }],
    };
    const ctx = { logger, types: ['account', 'database'] as any };
    const scopes = await provider.scopes(source, ctx);
    expect(scopes).toEqual([
      { id: ACCOUNT, description: `Cloudflare account ${ACCOUNT}` },
    ]);
    const found: DiscoveredResource[] = [];
    for await (const r of provider.discover(source, scopes[0], ctx))
      found.push(r);
    expect(found.map(r => [r.type, r.name, r.accountAlias])).toEqual([
      ['account', 'Ops', undefined],
      ['database', 'orders', 'ops'],
    ]);
    expect(requests.map(r => r.pathname)).not.toContain('/client/v4/accounts');
  });

  it('retries rate limits and server errors', async () => {
    let calls = 0;
    const routes = standardRoutes();
    const zones = routes['/zones'];
    routes['/zones'] = url => {
      calls += 1;
      if (calls === 1)
        return { status: 429, body: {}, headers: { 'retry-after': '2' } };
      if (calls === 2) return { status: 503, body: {} };
      return zones(url);
    };
    const sleep = jest.fn(async () => {});
    const { fetchFn } = fakeCloudflare(routes);
    const provider = createCloudflareProvider({
      apiToken: 'test-token',
      fetch: fetchFn,
      sleep,
    });
    expect(await discoverAll(provider, ['dns-zone'])).toHaveLength(2);
    expect(sleep.mock.calls).toEqual([[2000], [1000]]);
  });

  it('fails the scope on API errors, with Cloudflare’s message', async () => {
    const routes = standardRoutes();
    routes[`/accounts/${ACCOUNT}/r2/buckets`] = () => ({
      status: 403,
      body: {
        success: false,
        errors: [
          {
            code: 10042,
            message: 'Please enable R2 through the Cloudflare Dashboard.',
          },
        ],
      },
    });
    const { fetchFn } = fakeCloudflare(routes);
    const provider = createCloudflareProvider({
      apiToken: 'test-token',
      fetch: fetchFn,
    });
    const run = discoverAll(provider, ['bucket']);
    await expect(run).rejects.toThrow(CloudflareApiError);
    await expect(discoverAll(provider, ['bucket'])).rejects.toThrow(
      /r2\/buckets failed with 403: Please enable R2 through the Cloudflare Dashboard. \(10042\)/,
    );
  });

  it('needs a token', async () => {
    const saved = process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_API_TOKEN;
    try {
      const provider = createCloudflareProvider({
        fetch: fakeCloudflare({}).fetchFn,
      });
      await expect(discoverAll(provider)).rejects.toThrow(
        /CLOUDFLARE_API_TOKEN/,
      );
    } finally {
      if (saved !== undefined) process.env.CLOUDFLARE_API_TOKEN = saved;
    }
  });

  it('rejects invalid source options', async () => {
    const provider = createCloudflareProvider({ apiToken: 't' });
    await expect(
      provider.scopes(
        { vendor: 'cloudflare', accounts: [''] },
        { logger, types: [] },
      ),
    ).rejects.toThrow(/Invalid cloudflare source: accounts.0/);
  });

  it('produces entities the importer accepts', async () => {
    const { fetchFn } = fakeCloudflare(standardRoutes());
    const config = parseImportConfig({
      name: 'cf',
      repo: { owner: 'o', name: 'r' },
      defaults: { owner: 'group:default/platform' },
      sources: [{ vendor: 'cloudflare' }],
    });
    const discovery = await discoverResources({
      config,
      providers: [
        createCloudflareProvider({ apiToken: 'test-token', fetch: fetchFn }),
      ],
      logger,
    });
    expect(discovery.sources[0].failures).toEqual([]);
    const plan = planImport({ config, discovery, files: [] });
    expect(plan.changes).toHaveLength(12);
    expect(
      plan.changes.every(
        c => c.action === 'create' && c.unresolved.length === 0,
      ),
    ).toBe(true);
    const worker = plan.changes.find(c =>
      c.path.endsWith('/function/ops-team-s-account-orders-worker.yaml'),
    );
    expect(worker).toMatchObject({
      content: expect.stringContaining(
        'triggers:\n    - ops-team-s-account-orders-queue\n',
      ),
    });
  });
});
