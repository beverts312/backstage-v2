import {
  DiscoveredResource,
  RepoFile,
  discoverResources,
  formatPlanMarkdown,
  parseImportConfig,
  planImport,
} from '@beverts312/backstage-plugin-cloud-resources-import';
import { ASSET_MAPPINGS, interval } from './assets';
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
    // Like Google, which takes regular expressions.
    const matching = assets.filter(a =>
      types.some(type => new RegExp(`^${type}$`).test(a.assetType)),
    );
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
  source: {
    types?: string[];
    scopes?: string[];
    includeApigee?: boolean;
  } = {},
  files: RepoFile[] = [],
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
  const plan = planImport({ config, discovery, files });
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
    `${COMPUTE_URL}/regions/us-east1/targetVpnGateways/vpn`,
    `${COMPUTE_URL}/zones/us-east1-b/targetInstances/vm`,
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

  describe('phase 2 types', () => {
    const NETWORK = {
      externalId:
        'compute.googleapis.com/projects/app-prod/global/networks/main',
    };
    const network = `${COMPUTE_URL}/global/networks/main`;
    const east = `${COMPUTE_URL}/regions/us-east1`;
    const inEast = (type: string, path: string, data: object) =>
      asset(
        `compute.googleapis.com/${type}`,
        `projects/app-prod/regions/us-east1/${path}`,
        { name: path.split('/').pop(), ...data },
        { location: 'us-east1' },
      );

    it('imports routers with Cloud NAT, and VPN gateways', async () => {
      const { byName } = await discover(
        [
          inEast('Router', 'routers/nat', {
            network,
            nats: [{ natIps: [`${east}/addresses/out`] }],
          }),
          inEast('Address', 'addresses/out', { address: '203.0.113.7' }),
          inEast('Router', 'routers/bgp', { network }),
          inEast('VpnGateway', 'vpnGateways/ha', {
            network,
            vpnInterfaces: [{ id: 0, ipAddress: '203.0.113.8' }],
          }),
          inEast('TargetVpnGateway', 'targetVpnGateways/classic', { network }),
        ],
        { types: ['gateway'] },
      );
      expect(byName.get('nat')).toMatchObject({
        region: 'us-east1',
        spec: { gatewayType: 'nat', publicIps: ['203.0.113.7'] },
        references: { networks: [NETWORK] },
      });
      expect(byName.get('bgp')?.spec?.gatewayType).toBeUndefined();
      expect(byName.get('ha')?.spec).toEqual({
        gatewayType: 'vpn',
        publicIps: ['203.0.113.8'],
      });
      expect(byName.get('classic')?.spec).toEqual({ gatewayType: 'vpn' });
      expect(byName.size).toBe(4);
    });

    const rule = (name: string, data: object) =>
      asset(
        'compute.googleapis.com/Firewall',
        `projects/app-prod/global/firewalls/${name}`,
        { name, network, direction: 'INGRESS', ...data },
      );

    it('imports firewall rules with what they protect', async () => {
      const vm = asset(
        'compute.googleapis.com/Instance',
        'projects/app-prod/zones/us-east1-b/instances/v',
        {
          name: 'v',
          tags: { items: ['web'] },
          networkInterfaces: [{ network }],
        },
      );
      const cluster = asset(
        'container.googleapis.com/Cluster',
        'projects/app-prod/locations/us-east1/clusters/c',
        {
          name: 'c',
          networkConfig: { network: 'projects/app-prod/global/networks/main' },
          nodePools: [{ config: { tags: ['web'] } }],
        },
      );
      const rules = [
        rule('web', {
          sourceRanges: ['10.1.0.0/16', '10.0.0.0/16'],
          targetTags: ['web'],
          allowed: [
            { IPProtocol: 'udp' },
            { IPProtocol: 'tcp', ports: ['443', '8000-8100'] },
          ],
        }),
        rule('out', {
          direction: 'EGRESS',
          destinationRanges: ['0.0.0.0/0'],
          denied: [{ IPProtocol: 'all' }],
        }),
        rule('off', { disabled: true, allowed: [{ IPProtocol: 'all' }] }),
        rule('gke-apps-0a1b2c3d-all', {}),
        rule('k8s-fw-abc', {}),
      ];
      const { byName } = await discover([vm, cluster, ...rules], {
        types: ['firewall', 'vm', 'cluster'],
      });
      const web = {
        direction: 'ingress',
        action: 'allow',
        cidrBlocks: ['10.0.0.0/16', '10.1.0.0/16'],
        description: '(on tag web)',
      };
      expect(byName.get('web')).toMatchObject({
        spec: {
          rules: [
            { ...web, protocol: 'tcp', ports: '443' },
            { ...web, protocol: 'tcp', ports: '8000-8100' },
            { ...web, protocol: 'udp' },
          ],
        },
        references: {
          network: NETWORK,
          appliesTo: [
            {
              externalId:
                'compute.googleapis.com/projects/app-prod/zones/us-east1-b/instances/v',
            },
            {
              externalId:
                'container.googleapis.com/projects/app-prod/locations/us-east1/clusters/c',
            },
          ],
        },
      });
      expect(byName.get('out')).toMatchObject({
        spec: {
          rules: [
            {
              direction: 'egress',
              action: 'deny',
              protocol: 'all',
              cidrBlocks: ['0.0.0.0/0'],
            },
          ],
        },
        // Without a target it is for the whole network.
        references: { appliesTo: [NETWORK] },
      });
      expect(byName.get('off')?.spec?.rules).toBeUndefined();
      expect(byName.size).toBe(5);
    });

    it('imports firewall policies of networks and folders', async () => {
      const policyRule = {
        direction: 'INGRESS',
        action: 'deny',
        match: {
          srcIpRanges: ['0.0.0.0/0'],
          srcRegionCodes: ['XX'],
          layer4Configs: [{ ipProtocol: 'tcp', ports: ['22'] }],
        },
      };
      const { byName } = await discover(
        [
          asset(
            'compute.googleapis.com/FirewallPolicy',
            'locations/global/firewallPolicies/999',
            {
              name: '999',
              shortName: 'baseline',
              parent: 'folders/333',
              rules: [policyRule, { ...policyRule, action: 'goto_next' }],
              associations: [{ attachmentTarget: 'folders/333' }],
            },
            { parent: `${CRM}/folders/333` },
          ),
          asset(
            'compute.googleapis.com/NetworkFirewallPolicy',
            'projects/app-prod/global/firewallPolicies/net',
            { name: 'net', associations: [{ attachmentTarget: network }] },
          ),
        ],
        { types: ['firewall', 'account'] },
      );
      expect(byName.get('baseline')).toMatchObject({
        account: { externalId: 'folders/333' },
        spec: {
          rules: [
            {
              direction: 'ingress',
              action: 'deny',
              protocol: 'tcp',
              ports: '22',
              cidrBlocks: ['0.0.0.0/0'],
              description: '(from country XX)',
            },
          ],
        },
        references: { appliesTo: [{ externalId: 'folders/333' }] },
      });
      expect(byName.get('net')).toMatchObject({
        account: { externalId: 'app-prod' },
        references: { appliesTo: [NETWORK] },
      });
    });

    it('tells Private Service Connect endpoints from load balancers', async () => {
      const assets = [
        inEast('ForwardingRule', 'forwardingRules/producer', { network }),
        inEast('ServiceAttachment', 'serviceAttachments/sa', {
          targetService: `${east}/forwardingRules/producer`,
        }),
        inEast('ForwardingRule', 'forwardingRules/consumer', {
          network,
          target: `${east}/serviceAttachments/sa`,
        }),
        inEast('ForwardingRule', 'forwardingRules/apis', {
          target: 'all-apis',
        }),
      ];
      const endpoints = await discover(assets, { types: ['private-endpoint'] });
      expect([...endpoints.byName.keys()]).toEqual(['consumer', 'apis']);
      expect(endpoints.byName.get('consumer')).toMatchObject({
        type: 'private-endpoint',
        references: {
          network: NETWORK,
          service: {
            externalId:
              'compute.googleapis.com/projects/app-prod/regions/us-east1/forwardingRules/producer',
          },
        },
      });
      const balancers = await discover(assets, { types: ['load-balancer'] });
      expect([...balancers.byName.keys()]).toEqual(['producer']);
    });

    it('imports API Gateway, and Apigee only when asked', async () => {
      const assets = [
        asset(
          'apigateway.googleapis.com/Gateway',
          'projects/app-prod/locations/us-east1/gateways/shop',
          { defaultHostname: 'shop-1.ue.gateway.dev' },
        ),
        asset(
          'apigee.googleapis.com/Instance',
          'organizations/app-prod/instances/eval',
          { name: 'eval', location: 'us-east1' },
        ),
      ];
      const { byName } = await discover(assets, { types: ['api-gateway'] });
      expect([...byName.values()]).toEqual([
        expect.objectContaining({
          name: 'shop',
          spec: {
            protocol: 'http',
            endpoint: 'https://shop-1.ue.gateway.dev',
          },
        }),
      ]);
      const all = await discover(assets, {
        types: ['api-gateway'],
        includeApigee: true,
      });
      expect(all.byName.get('eval')).toMatchObject({
        type: 'api-gateway',
        region: 'us-east1',
        account: { externalId: 'app-prod' },
      });
    });

    it('imports Kafka, BigQuery and Filestore', async () => {
      const kafka = 'projects/app-prod/locations/us-east1/clusters/events';
      const encryptionKey = { externalId: `cloudkms.googleapis.com/${KEY}` };
      const { byName } = await discover(
        [
          asset('managedkafka.googleapis.com/Cluster', kafka, {
            name: kafka,
            gcpConfig: { kmsKey: KEY },
          }),
          asset('managedkafka.googleapis.com/Topic', `${kafka}/topics/orders`, {
            partitionCount: 6,
          }),
          asset(
            'managedkafka.googleapis.com/Topic',
            `${kafka}/topics/__consumer_offsets`,
            {},
          ),
          asset(
            'bigquery.googleapis.com/Dataset',
            'projects/app-prod/datasets/sales',
            { defaultEncryptionConfiguration: { kmsKeyName: KEY } },
            { location: 'US' },
          ),
          asset(
            'bigquery.googleapis.com/Dataset',
            'projects/app-prod/datasets/_hidden',
            {},
          ),
          asset(
            'file.googleapis.com/Instance',
            'projects/app-prod/locations/us-east1-b/instances/share',
            { networks: [{ network: 'main' }], kmsKeyName: KEY },
          ),
        ],
        { types: ['stream', 'warehouse', 'filesystem'] },
      );
      expect([...byName.keys()].sort()).toEqual([
        'events',
        'events-orders',
        'sales',
        'share',
      ]);
      expect(byName.get('events')).toMatchObject({
        spec: { engine: 'kafka' },
        references: { encryptionKey },
      });
      expect(byName.get('events-orders')?.spec).toEqual({
        engine: 'kafka',
        partitions: 6,
      });
      expect(byName.get('sales')).toMatchObject({
        region: 'us',
        spec: { engine: 'bigquery' },
        references: { encryptionKey },
      });
      expect(byName.get('share')).toMatchObject({
        spec: { protocol: 'nfs' },
        references: { encryptionKey, network: NETWORK },
      });
    });

    it('asks for new types so that an unknown one fails nothing', async () => {
      const { requests } = await discover([], { types: ['bucket', 'gateway'] });
      const asked = requests.at(-1)!.searchParams.getAll('assetTypes');
      expect(asked).toEqual([
        'storage.googleapis.com/Bucket',
        expect.stringContaining(
          '(cloudresourcemanager\\.googleapis\\.com/Project|',
        ),
      ]);
    });

    it('moves a Cloud Run service from function to container-service in place', async () => {
      const name = 'projects/app-prod/locations/us-east1/services/api';
      const service = asset(
        'run.googleapis.com/Service',
        name,
        {
          spec: {
            template: {
              metadata: {
                annotations: {
                  'run.googleapis.com/network-interfaces':
                    '[{"network":"main","subnetwork":"apps"}]',
                },
              },
              spec: { containers: [{ image: 'ghcr.io/example/api:3' }] },
            },
          },
        },
        { location: 'us-east1' },
      );
      const subnet = inEast('Subnetwork', 'subnetworks/apps', {});
      const path = 'google/app-prod/function/app-prod-api.yaml';
      const before = `apiVersion: backstage.io/v1alpha1
kind: Resource
metadata:
  name: app-prod-api
  description: Our public API # written by hand
  annotations:
    cloud-resources.beverts312.io/managed-by: importer
    cloud-resources.beverts312.io/source: google
spec:
  type: function
  owner: group:default/shop
  system: shop
  vendor: google
  externalId: run.googleapis.com/${name}
  region: us-east1
  runtime: nodejs22
`;
      const { plan } = await discover(
        [service, subnet],
        { types: ['container-service', 'function', 'subnet'] },
        [{ path, content: before }],
      );
      const change = plan.changes.find(c => c.path === path);
      expect(change).toMatchObject({
        action: 'update',
        name: 'app-prod-api',
        previousType: 'function',
        content: `${before
          .replace('type: function', 'type: container-service')
          .replace('  runtime: nodejs22\n', '')}  image: ghcr.io/example/api
  subnets:
    - app-prod-apps-us-east1
`,
      });
      expect(plan.changes.filter(c => c.type === 'container-service')).toEqual([
        change,
      ]);
      expect(formatPlanMarkdown(plan)).toContain(
        `\`${path}\`: function → container-service`,
      );
    });
  });

  it('has an asset type for every mapping, and the other way around', () => {
    expect(
      new Set([
        'account',
        ...Object.values(ASSET_MAPPINGS).flatMap(m => [
          m.type,
          ...(m.otherTypes ?? []),
        ]),
      ]),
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
});
