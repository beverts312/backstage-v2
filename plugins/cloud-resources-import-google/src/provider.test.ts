import {
  DiscoveredResource,
  discoverResources,
  parseImportConfig,
  planImport,
} from '@beverts312/backstage-plugin-cloud-resources-import';
import { ASSET_MAPPINGS, imageRepository, interval } from './assets';
import { Asset, GoogleApiError } from './client';
import { GOOGLE_MAPPINGS } from './mappings';
import { regionOf } from './names';
import { createGoogleProvider } from './provider';

const ORG = 'organizations/111';
const CRM = '//cloudresourcemanager.googleapis.com';
const COMPUTE_URL = 'https://www.googleapis.com/compute/v1/projects/app-prod';
const KEY = 'projects/app-prod/locations/us/keyRings/main/cryptoKeys/data-key';

const asset = (
  assetType: string,
  path: string,
  data: Record<string, unknown>,
  resource: Partial<Asset['resource']> = {},
): Asset => ({
  name: `//${assetType.split('/')[0]}/${path}`,
  assetType,
  resource: { parent: `${CRM}/projects/222`, data, ...resource },
});

const hierarchy: Asset[] = [
  asset(
    'cloudresourcemanager.googleapis.com/Organization',
    ORG,
    { displayName: 'example.com' },
    { parent: undefined },
  ),
  asset(
    'cloudresourcemanager.googleapis.com/Folder',
    'folders/333',
    { displayName: 'Production', lifecycleState: 'ACTIVE' },
    { parent: `${CRM}/${ORG}` },
  ),
  asset(
    'cloudresourcemanager.googleapis.com/Project',
    'projects/222',
    {
      projectId: 'app-prod',
      projectNumber: '222',
      lifecycleState: 'ACTIVE',
      labels: { team: 'apps' },
    },
    { parent: `${CRM}/folders/333` },
  ),
];

const logger = { info: jest.fn(), warn: jest.fn() };
const auth = {
  getRequestHeaders: async () => ({ authorization: 'Bearer test-token' }),
};
const json = (body: unknown, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers });

/** Answers like Google: only the asset types that were asked for. */
function fakeGoogle(assets: Asset[], pageSize = 1000) {
  const requests: URL[] = [];
  const fetchFn = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    requests.push(url);
    expect(new Headers(init?.headers).get('authorization')).toBe(
      'Bearer test-token',
    );
    if (url.pathname.endsWith('/organizations:search')) {
      return json({
        organizations: [{ name: ORG, displayName: 'example.com' }],
      });
    }
    expect(url.searchParams.get('contentType')).toBe('RESOURCE');
    const types = url.searchParams.getAll('assetTypes');
    const matching = assets.filter(a => types.includes(a.assetType));
    const start = Number(url.searchParams.get('pageToken') ?? 0);
    const next = start + pageSize;
    return json({
      assets: matching.slice(start, next),
      ...(next < matching.length ? { nextPageToken: String(next) } : {}),
    });
  }) as typeof fetch;
  return { fetchFn, requests };
}

async function discover(
  assets: Asset[],
  source: { types?: string[]; scopes?: string[] } = {},
) {
  const { fetchFn, requests } = fakeGoogle([...hierarchy, ...assets]);
  const config = parseImportConfig({
    name: 'google',
    repo: { owner: 'o', name: 'r' },
    defaults: { owner: 'group:default/platform' },
    sources: [{ vendor: 'google', ...source }],
  });
  const discovery = await discoverResources({
    config,
    providers: [createGoogleProvider({ auth, fetch: fetchFn })],
    logger,
  });
  expect(discovery.sources[0].failures).toEqual([]);
  // Throws when a mapped field isn't declared or breaks the type's schema.
  const plan = planImport({ config, discovery, files: [] });
  const byName = new Map<string, DiscoveredResource>(
    discovery.resources.map(r => [r.name, r]),
  );
  return { byName, plan, requests };
}

const one = async (a: Asset, types?: string[]) => {
  const { byName } = await discover([a], { types });
  const found = [...byName.values()].filter(r => r.type !== 'account');
  expect(found.length).toBeLessThanOrEqual(1);
  return found[0];
};

describe('createGoogleProvider', () => {
  beforeEach(() => jest.clearAllMocks());

  it('discovers the hierarchy of every organization by default', async () => {
    const { byName, plan } = await discover([]);
    expect(byName.get('example.com')).toMatchObject({
      type: 'account',
      externalId: ORG,
      spec: { accountId: '111' },
    });
    expect(byName.get('example.com')?.references).toBeUndefined();
    expect(byName.get('Production')).toMatchObject({
      externalId: 'folders/333',
      references: { parent: { externalId: ORG } },
    });
    expect(byName.get('app-prod')).toMatchObject({
      externalId: 'app-prod',
      spec: { accountId: 'app-prod' },
      references: { parent: { externalId: 'folders/333' } },
      tags: { team: 'apps' },
    });
    expect(plan.changes.map(c => c.name).sort()).toEqual([
      'google-app-prod',
      'google-example-com',
      'google-production',
    ]);
  });

  it('uses the listed scopes, and only asks for the types it needs', async () => {
    const { requests } = await discover([], {
      scopes: ['folders/333'],
      types: ['bucket'],
    });
    expect(requests.map(r => r.pathname)).toEqual(['/v1/folders/333/assets']);
    expect(requests[0].searchParams.getAll('assetTypes')).toEqual([
      'cloudresourcemanager.googleapis.com/Project',
      'storage.googleapis.com/Bucket',
    ]);
  });

  it('only asks for opt-in types when they are listed', async () => {
    const { requests } = await discover([]);
    const types = requests.at(-1)!.searchParams.getAll('assetTypes');
    expect(types).not.toContain('compute.googleapis.com/Instance');
    expect(types).not.toContain('iam.googleapis.com/ServiceAccount');
  });

  it('follows page tokens', async () => {
    const { fetchFn, requests } = fakeGoogle(hierarchy, 1);
    const provider = createGoogleProvider({ auth, fetch: fetchFn });
    const found = [];
    for await (const r of provider.discover(
      { vendor: 'google' },
      { id: ORG },
      { logger, types: ['account'] },
    )) {
      found.push(r);
    }
    expect(found).toHaveLength(3);
    expect(requests).toHaveLength(3);
  });

  it('leaves out projects being deleted and what is in them', async () => {
    const { byName } = await discover([
      asset('cloudresourcemanager.googleapis.com/Project', 'projects/999', {
        projectId: 'old',
        lifecycleState: 'DELETE_REQUESTED',
      }),
      asset('pubsub.googleapis.com/Topic', 'projects/old/topics/gone', {
        name: 'projects/old/topics/gone',
      }),
    ]);
    expect([...byName.keys()]).toEqual([
      'example.com',
      'Production',
      'app-prod',
    ]);
  });

  it('connects networks, subnets and clusters, by project id or number', async () => {
    const { byName, plan } = await discover([
      asset(
        'compute.googleapis.com/Network',
        'projects/app-prod/global/networks/main',
        { name: 'main' },
        { location: 'global' },
      ),
      asset(
        'compute.googleapis.com/Subnetwork',
        'projects/app-prod/regions/us-central1/subnetworks/apps',
        {
          name: 'apps',
          ipCidrRange: '10.0.0.0/20',
          network: `${COMPUTE_URL}/global/networks/main`,
        },
        { location: 'us-central1' },
      ),
      asset(
        'container.googleapis.com/Cluster',
        'projects/app-prod/locations/us-central1-a/clusters/web',
        {
          name: 'web',
          currentMasterVersion: '1.33.5-gke.1080000',
          endpoint: '203.0.113.7',
          networkConfig: {
            network: 'projects/222/global/networks/main',
            subnetwork: 'projects/222/regions/us-central1/subnetworks/apps',
          },
        },
        { location: 'us-central1-a' },
      ),
    ]);
    expect(byName.get('main')).toMatchObject({
      type: 'network',
      region: undefined,
      accountAlias: 'app-prod',
      account: { externalId: 'app-prod' },
      externalId:
        'compute.googleapis.com/projects/app-prod/global/networks/main',
    });
    expect(byName.get('web')).toMatchObject({
      region: 'us-central1',
      spec: { kubernetesVersion: '1.33' },
    });
    const cluster = plan.changes.find(c => c.name === 'app-prod-web') as any;
    expect(cluster.content).toContain('network: app-prod-main');
    expect(cluster.content).toContain('- app-prod-apps-us-central1');
    expect(plan.warnings).toEqual([]);
  });

  it('takes the project of a bucket from its parent, and finds its key', async () => {
    const { byName, plan } = await discover([
      asset(
        'storage.googleapis.com/Bucket',
        'app-uploads',
        {
          name: 'app-uploads',
          versioning: { enabled: true },
          iamConfiguration: { publicAccessPrevention: 'enforced' },
          encryption: { defaultKmsKeyName: KEY },
        },
        { location: 'us' },
      ),
      asset('cloudkms.googleapis.com/CryptoKey', KEY, {
        name: KEY,
        purpose: 'ENCRYPT_DECRYPT',
        rotationPeriod: '7776000s',
        versionTemplate: { protectionLevel: 'HSM' },
      }),
    ]);
    expect(byName.get('app-uploads')).toMatchObject({
      externalId: 'app-uploads',
      account: { externalId: 'app-prod' },
      region: 'us',
      spec: { versioning: true, publicAccess: false },
    });
    expect(byName.get('data-key')?.spec).toEqual({
      purpose: 'encrypt',
      protection: 'hsm',
      rotation: { enabled: true, interval: '90d' },
    });
    const bucket = plan.changes.find(c => c.path.includes('/bucket/')) as any;
    expect(bucket.content).toContain('encryptionKey: app-prod-data-key');
  });

  describe('functions, services and topics', () => {
    const topic = 'projects/app-prod/topics/orders';
    const location = 'projects/app-prod/locations/us-central1';
    const subscription = (id: string, pushEndpoint?: string) =>
      asset(
        'pubsub.googleapis.com/Subscription',
        `projects/app-prod/subscriptions/${id}`,
        { topic, pushConfig: pushEndpoint ? { pushEndpoint } : {} },
      );
    const service = (id: string, url: string) =>
      asset('run.googleapis.com/Service', `${location}/services/${id}`, {
        metadata: { name: id },
        spec: {
          template: {
            spec: {
              containers: [
                { image: `us-docker.pkg.dev/app-prod/apps/${id}:v1@sha256:ab` },
              ],
              serviceAccountName: 'run@app-prod.iam.gserviceaccount.com',
            },
          },
        },
        status: { url },
      });
    const gen2 = asset(
      'cloudfunctions.googleapis.com/Function',
      `${location}/functions/on-order`,
      {
        name: `${location}/functions/on-order`,
        environment: 'GEN_2',
        buildConfig: { runtime: 'nodejs24' },
        eventTrigger: { pubsubTopic: topic },
        serviceConfig: {
          service: 'projects/222/locations/us-central1/services/on-order',
          uri: 'https://on-order-x.a.run.app',
        },
      },
    );
    const gen1 = (id: string) =>
      asset(
        'cloudfunctions.googleapis.com/CloudFunction',
        `${location}/functions/${id}`,
        {
          name: `${location}/functions/${id}`,
          runtime: 'python313',
          eventTrigger: { resource: 'projects/_/buckets/app-uploads' },
        },
      );
    const topicAsset = asset('pubsub.googleapis.com/Topic', topic, {
      name: topic,
    });

    it('imports a function once, not also as the service that runs it', async () => {
      const { byName } = await discover([
        gen2,
        service('on-order', 'https://on-order-x.a.run.app'),
        service('web', 'https://web-x.a.run.app'),
      ]);
      expect(byName.get('on-order')).toMatchObject({
        type: 'function',
        spec: { runtime: 'nodejs24' },
        references: {
          triggers: [{ externalId: `pubsub.googleapis.com/${topic}` }],
        },
      });
      expect(byName.get('web')).toMatchObject({
        type: 'container-service',
        spec: { image: 'us-docker.pkg.dev/app-prod/apps/web' },
      });
    });

    it('still tells them apart when functions are not imported', async () => {
      const { byName } = await discover(
        [gen2, service('on-order', 'https://on-order-x.a.run.app')],
        { types: ['container-service'] },
      );
      expect(byName.size).toBe(0);
    });

    it('takes first generation functions from the v1 API only', async () => {
      const v2 = gen1('resize');
      v2.assetType = 'cloudfunctions.googleapis.com/Function';
      v2.resource!.data!.environment = 'GEN_1';
      const { byName } = await discover([gen1('resize'), v2]);
      expect(byName.get('resize')).toMatchObject({
        spec: { runtime: 'python313' },
        references: { triggers: [{ externalId: 'app-uploads' }] },
      });
    });

    it('lists what a topic pushes to', async () => {
      const { byName } = await discover([
        topicAsset,
        gen2,
        service('on-order', 'https://on-order-x.a.run.app'),
        service('web', 'https://web-x.a.run.app'),
        subscription('a', 'https://web-x.a.run.app/events?x=1'),
        subscription('b', 'https://on-order-x.a.run.app'),
        subscription('c', 'https://elsewhere.example.com/hook'),
        subscription('pull'),
      ]);
      expect(byName.get('orders')?.references).toEqual({
        subscribers: [
          { externalId: `run.googleapis.com/${location}/services/web` },
          {
            externalId: `cloudfunctions.googleapis.com/${location}/functions/on-order`,
          },
        ],
      });
    });

    it('tells functions on the shared cloudfunctions.net host apart', async () => {
      const host = 'https://us-central1-app-prod.cloudfunctions.net';
      const named = (id: string) =>
        asset(
          'cloudfunctions.googleapis.com/Function',
          `${location}/functions/${id}`,
          {
            name: `${location}/functions/${id}`,
            environment: 'GEN_2',
            url: `${host}/${id}`,
          },
        );
      const { byName } = await discover([
        topicAsset,
        named('first'),
        named('second'),
        subscription('a', `${host}/first`),
      ]);
      expect(byName.get('orders')?.references).toEqual({
        subscribers: [
          {
            externalId: `cloudfunctions.googleapis.com/${location}/functions/first`,
          },
        ],
      });
    });

    it('sets identity only when identities are imported', async () => {
      const assets = [
        service('web', 'https://web-x.a.run.app'),
        asset(
          'iam.googleapis.com/ServiceAccount',
          'projects/app-prod/serviceAccounts/1234567890',
          { email: 'run@app-prod.iam.gserviceaccount.com' },
        ),
      ];
      const without = await discover(assets);
      expect(without.byName.get('web')?.references).toEqual({});
      const { byName, plan } = await discover(assets, {
        types: ['account', 'container-service', 'identity'],
      });
      expect(byName.get('web')?.references).toEqual({
        identity: { externalId: 'run@app-prod.iam.gserviceaccount.com' },
      });
      expect(plan.warnings).toEqual([]);
    });
  });

  it.each([
    [
      'Cloud SQL',
      asset(
        'sqladmin.googleapis.com/Instance',
        'projects/app-prod/instances/db',
        {
          name: 'db',
          region: 'us-east1',
          databaseVersion: 'MYSQL_8_0',
          settings: { tier: 'db-f1-micro', availabilityType: 'REGIONAL' },
        },
      ),
      {
        type: 'database',
        region: 'us-east1',
        spec: {
          engine: 'mysql',
          engineVersion: '8.0',
          tier: 'db-f1-micro',
          highAvailability: true,
        },
      },
    ],
    [
      'the default Firestore database',
      asset(
        'firestore.googleapis.com/Database',
        'projects/app-prod/databases/(default)',
        { locationId: 'nam5', type: 'FIRESTORE_NATIVE' },
      ),
      { name: 'firestore', region: 'nam5', spec: { engine: 'firestore' } },
    ],
    [
      'Spanner',
      asset(
        'spanner.googleapis.com/Instance',
        'projects/app-prod/instances/s',
        {
          name: 'projects/app-prod/instances/s',
          config: 'projects/app-prod/instanceConfigs/regional-us-west1',
        },
      ),
      { name: 's', region: 'us-west1', spec: { engine: 'spanner' } },
    ],
    [
      'Redis',
      asset(
        'redis.googleapis.com/Instance',
        'projects/app-prod/locations/us-east1/instances/r',
        {
          name: 'projects/app-prod/locations/us-east1/instances/r',
          redisVersion: 'REDIS_7_2',
          tier: 'STANDARD_HA',
        },
      ),
      { spec: { engine: 'redis', engineVersion: '7.2', tier: 'standard_ha' } },
    ],
    [
      'Memcached',
      asset(
        'memcache.googleapis.com/Instance',
        'projects/app-prod/locations/us-east1/instances/m',
        {
          name: 'projects/app-prod/locations/us-east1/instances/m',
          memcacheVersion: 'MEMCACHE_1_6_15',
        },
      ),
      { spec: { engine: 'memcached', engineVersion: '1.6.15' } },
    ],
    [
      'Artifact Registry',
      asset(
        'artifactregistry.googleapis.com/Repository',
        'projects/222/locations/us-central1/repositories/apps',
        {
          name: 'projects/222/locations/us-central1/repositories/apps',
          format: 'DOCKER',
        },
        { location: 'us-central1' },
      ),
      {
        spec: {
          format: 'docker',
          url: 'us-central1-docker.pkg.dev/app-prod/apps',
        },
      },
    ],
    [
      'Cloud DNS',
      asset(
        'dns.googleapis.com/ManagedZone',
        'projects/app-prod/managedZones/77',
        {
          name: 'example',
          dnsName: 'example.com.',
          visibility: 'PUBLIC',
          nameServers: ['ns-b.example.', 'ns-a.example.'],
        },
      ),
      {
        spec: {
          domain: 'example.com',
          visibility: 'public',
          nameservers: ['ns-a.example', 'ns-b.example'],
        },
      },
    ],
    [
      'a managed certificate, without its changing expiry',
      asset(
        'compute.googleapis.com/SslCertificate',
        'projects/app-prod/global/sslCertificates/c',
        {
          name: 'c',
          type: 'MANAGED',
          managed: { domains: ['example.com'] },
          expireTime: '2027-01-01T00:00:00Z',
        },
      ),
      {
        spec: {
          domains: ['example.com'],
          autoRenew: true,
          expiresAt: undefined,
        },
      },
    ],
    [
      'an uploaded certificate',
      asset(
        'certificatemanager.googleapis.com/Certificate',
        'projects/app-prod/locations/global/certificates/u',
        {
          name: 'projects/app-prod/locations/global/certificates/u',
          selfManaged: {},
          sanDnsnames: ['example.org'],
          expireTime: '2027-01-01T00:00:00Z',
        },
      ),
      {
        spec: {
          domains: ['example.org'],
          autoRenew: false,
          expiresAt: '2027-01-01T00:00:00Z',
        },
      },
    ],
    [
      'an HTTPS load balancer',
      asset(
        'compute.googleapis.com/GlobalForwardingRule',
        'projects/app-prod/global/forwardingRules/https',
        {
          name: 'https',
          loadBalancingScheme: 'EXTERNAL_MANAGED',
          target: `${COMPUTE_URL}/global/targetHttpsProxies/web`,
        },
      ),
      { spec: { scheme: 'external', layer: 'l7' } },
    ],
    [
      'an internal passthrough load balancer',
      asset(
        'compute.googleapis.com/ForwardingRule',
        'projects/app-prod/regions/us-east1/forwardingRules/tcp',
        {
          name: 'tcp',
          loadBalancingScheme: 'INTERNAL',
          backendService: `${COMPUTE_URL}/regions/us-east1/backendServices/b`,
        },
      ),
      { spec: { scheme: 'internal', layer: 'l4' } },
    ],
    [
      'a secret, named by project number',
      asset(
        'secretmanager.googleapis.com/Secret',
        'projects/222/secrets/api-key',
        {
          name: 'projects/222/secrets/api-key',
          replication: { automatic: {} },
        },
      ),
      {
        name: 'api-key',
        externalId:
          'secretmanager.googleapis.com/projects/app-prod/secrets/api-key',
      },
    ],
  ])('maps %s', async (_, input, expected) => {
    expect(await one(input)).toMatchObject(expected);
  });

  it.each([
    `${COMPUTE_URL}/regions/us-east1/serviceAttachments/sa`,
    `${COMPUTE_URL}/regions/us-east1/targetVpnGateways/vpn`,
    'all-apis',
  ])('leaves out the forwarding rule to %s', async target => {
    expect(
      await one(
        asset(
          'compute.googleapis.com/ForwardingRule',
          'projects/app-prod/regions/us-east1/forwardingRules/x',
          { name: 'x', target },
        ),
      ),
    ).toBeUndefined();
  });

  it('imports VMs but not GKE nodes', async () => {
    const vm = (labels: Record<string, string>) =>
      asset(
        'compute.googleapis.com/Instance',
        'projects/app-prod/zones/us-east1-b/instances/v',
        {
          name: 'v',
          machineType: `${COMPUTE_URL}/zones/us-east1-b/machineTypes/e2-small`,
          zone: `${COMPUTE_URL}/zones/us-east1-b`,
          labels,
        },
        { location: 'us-east1-b' },
      );
    expect(await one(vm({}), ['vm'])).toMatchObject({
      region: 'us-east1',
      spec: { machineType: 'e2-small', zone: 'us-east1-b' },
    });
    expect(await one(vm({ 'goog-gke-node': '' }), ['vm'])).toBeUndefined();
  });

  it('has an asset type for every mapping, and the other way around', () => {
    expect(
      new Set(['account', ...Object.values(ASSET_MAPPINGS).map(m => m.type)]),
    ).toEqual(new Set(GOOGLE_MAPPINGS.map(m => m.type)));
  });

  describe('errors', () => {
    const scan = async (fetchFn: typeof fetch, sleep = jest.fn()) => {
      const provider = createGoogleProvider({ auth, fetch: fetchFn, sleep });
      const ctx = { logger, types: ['account' as const] };
      const found = [];
      for (const scope of await provider.scopes({ vendor: 'google' }, ctx)) {
        for await (const r of provider.discover(
          { vendor: 'google' },
          scope,
          ctx,
        )) {
          found.push(r);
        }
      }
      return found;
    };

    it('fails instead of finding nothing when it sees no organization', async () => {
      await expect(scan(async () => json({}))).rejects.toThrow(
        /can see no organization/,
      );
    });

    it('passes on what Google says', async () => {
      const denied = async () =>
        json({ error: { message: 'Cloud Asset API is disabled' } }, 403);
      const error = await scan(denied).catch(e => e);
      expect(error).toBeInstanceOf(GoogleApiError);
      expect(error.message).toMatch(/403: Cloud Asset API is disabled/);
    });

    it('retries rate limits and server errors', async () => {
      const { fetchFn } = fakeGoogle(hierarchy);
      const failures = [json({}, 429, { 'retry-after': '7' }), json({}, 503)];
      const sleep = jest.fn().mockResolvedValue(undefined);
      const flaky = (async (...args: Parameters<typeof fetch>) =>
        failures.shift() ?? fetchFn(...args)) as typeof fetch;
      expect(await scan(flaky, sleep)).toHaveLength(3);
      expect(sleep.mock.calls).toEqual([[7000], [2000]]);
    });

    it('fails on a repeated page token', async () => {
      const stuck = (async () =>
        json({
          organizations: [{ name: ORG }],
          nextPageToken: 'same',
        })) as typeof fetch;
      await expect(scan(stuck)).rejects.toThrow(/repeated a page token/);
    });

    it('rejects scopes in the wrong form', async () => {
      await expect(
        createGoogleProvider({ auth }).scopes(
          { vendor: 'google', scopes: ['my-project'] },
          { logger, types: [] },
        ),
      ).rejects.toThrow(/Invalid google source: scopes.0: must be/);
    });
  });
});

describe('helpers', () => {
  it('shortens zones to regions', () => {
    expect(regionOf('us-central1-a')).toBe('us-central1');
    expect(regionOf('northamerica-northeast1')).toBe('northamerica-northeast1');
    expect(regionOf('US')).toBe('us');
    expect(regionOf('global')).toBeUndefined();
  });

  it('formats durations', () => {
    expect(['86400s', '7200s', '90s'].map(interval)).toEqual([
      '1d',
      '2h',
      '90s',
    ]);
  });

  it('keeps a registry port when it drops the tag', () => {
    expect(imageRepository('localhost:5000/app:v1')).toBe('localhost:5000/app');
    expect(imageRepository('localhost:5000/app')).toBe('localhost:5000/app');
  });
});
