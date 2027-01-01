import {
  cloudResourceSchemas,
  commonFieldsSchema,
  entityRefSchema,
} from './schemas';
import { CLOUD_RESOURCE_TYPES, CloudResourceType } from './types';

describe('entityRefSchema', () => {
  it('normalises refs and defaults the kind to resource', () => {
    expect(entityRefSchema.parse('Aws-Prod')).toBe('resource:default/aws-prod');
    expect(entityRefSchema.parse('key:kms/Main')).toBe('key:kms/main');
  });

  it('rejects malformed refs', () => {
    expect(entityRefSchema.safeParse('').success).toBe(false);
  });
});

describe('commonFieldsSchema', () => {
  it('accepts an empty spec and the common fields', () => {
    expect(commonFieldsSchema.safeParse({}).success).toBe(true);
    expect(
      commonFieldsSchema.parse({
        vendor: 'aws',
        account: 'aws-prod',
        region: 'us-east-1',
        externalId: 'arn:aws:s3:::b',
        environment: 'production',
        network: 'prod-vpc',
      }),
    ).toMatchObject({
      account: 'resource:default/aws-prod',
      network: 'resource:default/prod-vpc',
    });
  });

  it('keeps unrelated spec keys', () => {
    expect(commonFieldsSchema.parse({ owner: 'team-a' })).toEqual({
      owner: 'team-a',
    });
  });

  it('rejects empty strings and bad refs', () => {
    expect(commonFieldsSchema.safeParse({ region: ' ' }).success).toBe(false);
    expect(commonFieldsSchema.safeParse({ account: '' }).success).toBe(false);
  });
});

const full: Record<CloudResourceType, Record<string, unknown>> = {
  account: { accountId: '123', parent: 'org' },
  network: { cidrBlocks: ['10.0.0.0/16'], peers: ['other-vpc'] },
  subnet: { cidrBlock: '10.0.1.0/24', zone: 'a', visibility: 'private' },
  bucket: {
    versioning: true,
    publicAccess: false,
    encryptionKey: 'k',
    storageClass: 'NEARLINE',
    labels: { team: 'orders' },
    lifecycleRules: [{ action: 'delete', ageDays: 30, prefixes: ['tmp/'] }],
    cors: [
      {
        origins: ['https://example.com'],
        methods: ['GET'],
        responseHeaders: ['Content-Type'],
        maxAgeSeconds: 3600,
      },
    ],
  },
  database: {
    engine: 'postgres',
    engineVersion: '17',
    tier: 'db.m5',
    highAvailability: true,
    endpoint: 'db:5432',
    subnets: ['subnet-a', 'subnet-b'],
  },
  cache: {
    engine: 'valkey',
    engineVersion: '8',
    tier: 'small',
    endpoint: 'c',
    subnets: ['subnet-a'],
  },
  queue: { fifo: true, deadLetterQueue: 'dlq', url: 'https://q' },
  topic: { subscribers: ['queue:default/q', 'function:default/f'] },
  cluster: {
    kubernetesVersion: '1.31',
    endpoint: 'https://k',
    kubernetesClusterName: 'prod',
    subnets: ['subnet-a'],
  },
  function: {
    runtime: 'nodejs22',
    triggers: ['t'],
    identity: 'role',
    subnets: ['subnet-a'],
  },
  registry: { format: 'docker', url: 'ghcr.io/x', visibility: 'public' },
  vm: { machineType: 'm5.large', image: 'ami', zone: 'a', subnet: 's' },
  'dns-zone': {
    domain: 'example.com',
    visibility: 'public',
    nameservers: ['ns1'],
  },
  'dns-record': {
    dnsZone: 'example-com',
    domain: 'www.example.com',
    recordType: 'CNAME',
    values: ['lb.example.net'],
    ttl: 300,
    proxied: true,
    routingPolicy: 'weighted',
    targets: ['lb'],
  },
  certificate: {
    domains: ['example.com'],
    issuer: 'Amazon',
    expiresAt: '2027-01-01',
    autoRenew: true,
  },
  cdn: { domains: ['example.com'], origins: ['bucket'] },
  'load-balancer': {
    scheme: 'external',
    layer: 'l7',
    dnsName: 'lb.example.com',
    targets: ['vm'],
    subnets: ['subnet-a'],
  },
  secret: { rotation: { enabled: true, interval: '30d' }, encryptionKey: 'k' },
  key: {
    purpose: 'encrypt',
    protection: 'hsm',
    rotation: { enabled: false },
  },
  identity: {
    principal: 'arn:aws:iam::1:role/x',
    principalType: 'role',
    trustedBy: [
      { github: 'example/orders', branch: 'main' },
      { identity: 'deployer' },
      { service: 'lambda.amazonaws.com' },
    ],
    access: [{ resource: 'assets', level: 'read' }],
  },
  gateway: {
    gatewayType: 'nat',
    networks: ['vpc'],
    subnet: 'public-a',
    publicIps: ['203.0.113.10'],
  },
  firewall: {
    rules: [
      {
        direction: 'ingress',
        action: 'allow',
        protocol: 'tcp',
        ports: '443',
        cidrBlocks: ['0.0.0.0/0'],
        description: 'HTTPS',
      },
    ],
    appliesTo: ['lb'],
  },
  'private-endpoint': {
    service: 'api',
    subnet: 'private-a',
    dnsName: 'api.internal',
  },
  'api-gateway': {
    protocol: 'http',
    endpoint: 'https://api.example.com',
    domains: ['api.example.com'],
    backends: ['fn'],
  },
  stream: {
    engine: 'kinesis',
    partitions: 4,
    retention: '24h',
    consumers: ['fn'],
    encryptionKey: 'k',
  },
  'container-service': {
    image: 'ghcr.io/x/web:1.0',
    desiredCount: 0,
    cluster: 'ecs',
    subnets: ['private-a'],
    identity: 'role',
  },
  warehouse: {
    engine: 'bigquery',
    endpoint: 'bigquery.googleapis.com',
    encryptionKey: 'k',
    subnets: ['private-a'],
  },
  filesystem: {
    protocol: 'nfs',
    throughput: 'elastic',
    encryptionKey: 'k',
    subnets: ['private-a'],
  },
};

// One bad value per type, for a field specific to it.
const invalid: Record<CloudResourceType, Record<string, unknown>> = {
  account: { parent: '' },
  network: { cidrBlocks: 'not-a-list' },
  subnet: { visibility: 'hidden' },
  bucket: { versioning: 'yes' },
  database: { highAvailability: 'yes' },
  cache: { engine: 'mongo' },
  queue: { fifo: 'yes' },
  topic: { subscribers: 'q' },
  cluster: { endpoint: '' },
  function: { triggers: [''] },
  registry: { visibility: 'internal' },
  vm: { subnet: '' },
  'dns-zone': { visibility: 'hidden' },
  'dns-record': { ttl: -1 },
  certificate: { autoRenew: 'yes' },
  cdn: { origins: [1] },
  'load-balancer': { layer: 'l3' },
  secret: { rotation: { enabled: 'yes' } },
  key: { purpose: 'store' },
  identity: { principalType: 'user' },
  gateway: { gatewayType: 'egress' },
  firewall: { rules: [{ direction: 'both' }] },
  'private-endpoint': { service: '' },
  'api-gateway': { backends: 'fn' },
  stream: { partitions: 1.5 },
  'container-service': { desiredCount: -1 },
  warehouse: { engine: '' },
  filesystem: { protocol: 'nfs4' },
};

describe('cloudResourceSchemas', () => {
  it('has a schema for every type', () => {
    expect(Object.keys(cloudResourceSchemas).sort()).toEqual(
      [...CLOUD_RESOURCE_TYPES].sort(),
    );
  });

  describe.each(CLOUD_RESOURCE_TYPES)('%s', type => {
    const schema = cloudResourceSchemas[type];

    it('accepts a spec with only the type', () => {
      expect(schema.safeParse({ type }).success).toBe(true);
    });

    it('accepts every field', () => {
      const result = schema.safeParse({
        type,
        vendor: 'aws',
        region: 'r',
        ...full[type],
      });
      expect(result.error).toBeUndefined();
      expect(result.success).toBe(true);
    });

    it('rejects an invalid field', () => {
      expect(schema.safeParse({ type, ...invalid[type] }).success).toBe(false);
    });
  });
});

describe('subnets', () => {
  it.each([
    'database',
    'cache',
    'cluster',
    'function',
    'load-balancer',
  ] as const)('normalises the refs on a %s and rejects bad ones', type => {
    const schema = cloudResourceSchemas[type];
    expect(
      schema.parse({ type, subnets: ['private-a', 'resource:net/b'] }).subnets,
    ).toEqual(['resource:default/private-a', 'resource:net/b']);
    expect(schema.safeParse({ type, subnets: [''] }).success).toBe(false);
    expect(schema.safeParse({ type, subnets: 'private-a' }).success).toBe(
      false,
    );
  });
});

describe('bucket lifecycle rules', () => {
  const parse = (rule: unknown) =>
    cloudResourceSchemas.bucket.safeParse({
      type: 'bucket',
      lifecycleRules: [rule],
    }).success;

  it.each([
    { action: 'delete', noncurrentDays: 7, newerVersions: 3 },
    { action: 'set-storage-class', storageClass: 'COLDLINE', ageDays: 90 },
    { action: 'abort-multipart-upload', ageDays: 7, prefixes: ['uploads/'] },
  ])('accepts %j', rule => {
    expect(parse(rule)).toBe(true);
  });

  it.each([
    { action: 'delete' },
    { action: 'delete', prefixes: ['tmp/'] },
    { action: 'delete', ageDays: 0 },
    // A misspelt condition next to a valid one.
    { action: 'delete', ageDays: 30, prefix: 'tmp/' },
    { action: 'delete', ageDays: 30, storageClass: 'COLDLINE' },
    { action: 'set-storage-class', ageDays: 30 },
    { action: 'abort-multipart-upload', prefixes: ['uploads/'] },
    { action: 'abort-multipart-upload', ageDays: 7, newerVersions: 1 },
    { action: 'archive', ageDays: 30 },
  ])('rejects %j', rule => {
    expect(parse(rule)).toBe(false);
  });
});

describe('mounts of a file system', () => {
  const parse = (path: string) =>
    cloudResourceSchemas.filesystem.safeParse({
      type: 'filesystem',
      mounts: [{ by: 'component:default/app', path }],
    }).success;

  it.each(['/media', '/mnt/media files'])('accepts %s', path => {
    expect(parse(path)).toBe(true);
  });

  it.each(['/', 'media', '/media/', '/media/../etc', '//media', '/./media'])(
    'rejects %s',
    path => {
      expect(parse(path)).toBe(false);
    },
  );
});

describe('trust and access of an identity', () => {
  const parse = (spec: Record<string, unknown>) =>
    cloudResourceSchemas.identity.safeParse({
      type: 'identity',
      vendor: 'aws',
      ...spec,
    });
  const problems = (spec: Record<string, unknown>) =>
    parse(spec).error?.issues.map(i => `${i.path.join('.')}: ${i.message}`);

  it.each([
    { github: 'example/orders', branch: 'main' },
    { github: 'example/orders.js', branch: 'release/1.x' },
    { github: 'example/orders', anyBranch: true },
    { identity: 'resource:default/shop-deployer' },
    { service: 'lambda.amazonaws.com' },
    { service: 'ecs-tasks.amazonaws.com' },
  ])('accepts trust in %j', entry => {
    expect(problems({ trustedBy: [entry] })).toBeUndefined();
  });

  it.each([
    [{}, 'Needs exactly one of github, identity and service'],
    [
      { github: 'example/orders', branch: 'main', identity: 'deployer' },
      'Needs exactly one of github, identity and service',
    ],
    [
      { identity: 'deployer', service: 'lambda.amazonaws.com' },
      'Needs exactly one of github, identity and service',
    ],
    [
      { github: 'example/orders' },
      'github needs either branch, or anyBranch: true',
    ],
    [
      { github: 'example/orders', branch: 'main', anyBranch: true },
      'github needs either branch, or anyBranch: true',
    ],
    [
      { identity: 'deployer', branch: 'main' },
      'branch and anyBranch are only for github',
    ],
    // A misspelt key next to a valid entry.
    [
      { github: 'example/orders', anyBranch: true, brnach: 'main' },
      'Unrecognized key: "brnach"',
    ],
  ])('rejects trust in %j', (entry, message) => {
    expect(problems({ trustedBy: [entry] })).toEqual([
      `trustedBy.0: ${message}`,
    ]);
  });

  it.each([
    ['github', { github: 'orders', branch: 'main' }],
    ['github', { github: 'example/*', branch: 'main' }],
    ['github', { github: 'https://github.com/example/orders', branch: 'main' }],
    ['branch', { github: 'example/orders', branch: '*' }],
    ['branch', { github: 'example/orders', branch: 'release/*' }],
    ['branch', { github: 'example/orders', branch: 'refs/heads/main' }],
    ['branch', { github: 'example/orders', branch: '' }],
    ['anyBranch', { github: 'example/orders', anyBranch: false }],
    ['identity', { identity: '' }],
    ['service', { service: '*' }],
    ['service', { service: 'lambda' }],
  ])('rejects the %s of %j', (key, entry) => {
    expect(problems({ trustedBy: [entry] })).toEqual([
      expect.stringMatching(`^trustedBy\\.0\\.${key}: `),
    ]);
  });

  it.each(['google', undefined])('rejects a service for vendor %s', vendor => {
    const trustedBy = [
      { identity: 'deployer' },
      { service: 'lambda.amazonaws.com' },
    ];
    expect(problems({ vendor, trustedBy })).toEqual([
      'trustedBy.1.service: Only for identities with vendor aws',
    ]);
  });

  it('accepts each level, and normalises the references', () => {
    const access = ['read', 'write', 'admin'].map(level => ({
      resource: `shop-${level}`,
      level,
    }));
    expect(parse({ access }).data?.access).toEqual([
      { resource: 'resource:default/shop-read', level: 'read' },
      { resource: 'resource:default/shop-write', level: 'write' },
      { resource: 'resource:default/shop-admin', level: 'admin' },
    ]);
  });

  it.each([
    ['access.0.level', { resource: 'assets', level: 'owner' }],
    ['access.0.level', { resource: 'assets' }],
    ['access.0.resource', { level: 'read' }],
    ['access.0', { resource: 'assets', level: 'read', levle: 'admin' }],
  ])('reports %s of %j', (path, entry) => {
    expect(problems({ access: [entry] })).toEqual([
      expect.stringMatching(`^${path.replace(/\./g, '\\.')}: `),
    ]);
  });

  it('rejects a resource that is listed twice', () => {
    const access = [
      { resource: 'assets', level: 'read' },
      { resource: 'resource:default/assets', level: 'admin' },
    ];
    expect(problems({ access })).toEqual([
      'access.1.resource: resource:default/assets is listed twice',
    ]);
  });

  it('compares principal and externalId only with the new fields', () => {
    const differ = { principal: 'a', externalId: 'b' };
    expect(problems(differ)).toBeUndefined();
    const message = 'principal: Must be the same as externalId, or left out';
    expect(problems({ ...differ, access: [] })).toEqual([message]);
    expect(problems({ ...differ, trustedBy: [] })).toEqual([message]);
    expect(
      problems({ principal: 'a', externalId: 'a', access: [] }),
    ).toBeUndefined();
    expect(problems({ externalId: 'a', access: [] })).toBeUndefined();
  });
});
