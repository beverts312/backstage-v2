import { parseImportConfig } from './config';
import { DiscoveryResult, SourceResult } from './discovery';
import { createMappingRegistry } from './mappings';
import { MassDeletionError, PlannedChange, planImport } from './plan';
import { RepoFile, RepoParseError } from './repo';
import { DiscoveredResource, ResourceMapping } from './types';

const mappings: ResourceMapping[] = [
  { vendor: 'aws', type: 'account', managedFields: ['accountId'] },
  { vendor: 'aws', type: 'key', managedFields: ['purpose'] },
  {
    vendor: 'aws',
    type: 'bucket',
    managedFields: ['versioning', 'publicAccess', 'encryptionKey'],
  },
  { vendor: 'aws', type: 'function', managedFields: ['runtime'] },
  {
    vendor: 'aws',
    type: 'identity',
    managedFields: ['principal', 'principalType'],
  },
  { vendor: 'aws', type: 'container-service', managedFields: ['image'] },
  { vendor: 'aws', type: 'queue', managedFields: ['fifo'] },
  { vendor: 'aws', type: 'load-balancer', managedFields: ['dnsName'] },
  {
    vendor: 'aws',
    type: 'dns-record',
    managedFields: ['recordType', 'values', 'targets'],
  },
];

const config = parseImportConfig({
  name: 'prod-clouds',
  repo: { owner: 'beverts312', name: 'catalog' },
  defaults: { owner: 'group:default/platform' },
  mapping: { owner: { tag: 'team', prefix: 'group:default/' } },
  sources: [{ vendor: 'aws' }],
});

const account: DiscoveredResource = {
  vendor: 'aws',
  type: 'account',
  externalId: '123456789012',
  name: 'prod',
  spec: { accountId: '123456789012' },
};
const key: DiscoveredResource = {
  vendor: 'aws',
  type: 'key',
  externalId: 'arn:aws:kms:us-east-1:123456789012:key/k1',
  name: 'k1',
  accountAlias: 'prod',
  account: { externalId: '123456789012' },
  region: 'us-east-1',
  spec: { purpose: 'encrypt' },
};
const bucket: DiscoveredResource = {
  vendor: 'aws',
  type: 'bucket',
  externalId: 'arn:aws:s3:::orders',
  name: 'orders',
  accountAlias: 'prod',
  account: { externalId: '123456789012' },
  region: 'us-east-1',
  spec: { versioning: true, publicAccess: false },
  references: { encryptionKey: { externalId: key.externalId } },
  tags: { team: 'orders' },
};

function discovery(
  resources: DiscoveredResource[],
  overrides: Partial<SourceResult> = {},
): DiscoveryResult {
  return {
    resources,
    registry: createMappingRegistry(mappings),
    sources: [
      {
        source: { vendor: 'aws' },
        types: mappings.map(m => m.type),
        scopes: [{ id: '123456789012/us-east-1' }],
        failures: [],
        ...overrides,
      },
    ],
  };
}

function plan(
  resources: DiscoveredResource[],
  files: RepoFile[] = [],
  options: {
    overrides?: Partial<SourceResult>;
    allowMassDelete?: boolean;
  } = {},
) {
  return planImport({
    config,
    discovery: discovery(resources, options.overrides),
    files,
    allowMassDelete: options.allowMassDelete,
  });
}

/** The repo after a plan is applied. */
function apply(files: RepoFile[], changes: PlannedChange[]): RepoFile[] {
  const byPath = new Map(files.map(f => [f.path, f.content]));
  for (const change of changes) {
    if (change.action === 'delete') byPath.delete(change.path);
    else byPath.set(change.path, change.content);
  }
  return [...byPath].map(([path, content]) => ({ path, content }));
}

const BUCKET_PATH = 'cloud-resources/aws/prod/bucket/prod-orders.yaml';

const BUCKET_FILE = `apiVersion: backstage.io/v1alpha1
kind: Resource
metadata:
  name: prod-orders
  annotations:
    cloud-resources.beverts312.io/managed-by: importer
    cloud-resources.beverts312.io/source: prod-clouds
spec:
  type: bucket
  owner: group:default/orders
  vendor: aws
  externalId: arn:aws:s3:::orders
  account: aws-prod
  region: us-east-1
  versioning: true
  publicAccess: false
  encryptionKey: prod-k1
`;

describe('planImport', () => {
  describe('new resources', () => {
    it('creates one file per resource', () => {
      const result = plan([account, key, bucket]);
      expect(result.changes.map(c => [c.action, c.path])).toEqual([
        ['create', 'cloud-resources/aws/prod/account/aws-prod.yaml'],
        ['create', BUCKET_PATH],
        ['create', 'cloud-resources/aws/prod/key/prod-k1.yaml'],
      ]);
      const created = result.changes.find(c => c.path === BUCKET_PATH);
      expect(created).toMatchObject({ action: 'create', content: BUCKET_FILE });
    });

    it('quotes ids that would read as numbers', () => {
      const result = plan([account]);
      expect(result.changes[0]).toMatchObject({
        content: expect.stringContaining('externalId: "123456789012"'),
      });
    });

    it('reports references it cannot resolve', () => {
      const result = plan([bucket]);
      expect(result.changes[0]).toMatchObject({
        unresolved: [
          { field: 'account', ref: { externalId: '123456789012' } },
          { field: 'encryptionKey', ref: { externalId: key.externalId } },
        ],
      });
    });
  });

  describe('re-imports', () => {
    it('plans nothing when nothing changed', () => {
      const first = plan([account, key, bucket]);
      const second = plan([account, key, bucket], apply([], first.changes));
      expect(second.changes).toEqual([]);
      expect(second.skipped).toEqual([]);
    });

    it('updates managed fields and keeps comments and hand-added fields', () => {
      const edited = `# Orders bucket. Owned by the orders team.
apiVersion: backstage.io/v1alpha1
kind: Resource
metadata:
  name: prod-orders
  description: Order exports, kept for 7 years. # set by hand
  annotations:
    cloud-resources.beverts312.io/managed-by: importer
    cloud-resources.beverts312.io/source: prod-clouds
  links:
    - url: https://wiki.example.com/orders
      title: Runbook
spec:
  type: bucket
  owner: group:default/payments # moved from orders in 2026
  system: orders
  vendor: aws
  externalId: arn:aws:s3:::orders
  account: aws-prod
  region: us-east-1
  # The importer owns versioning.
  versioning: true
  publicAccess: false
  encryptionKey: prod-k1
  retentionYears: 7
`;
      const result = plan(
        [account, key, { ...bucket, spec: { versioning: false } }],
        apply([], plan([account, key]).changes).concat({
          path: BUCKET_PATH,
          content: edited,
        }),
      );
      expect(result.changes).toEqual([
        expect.objectContaining({
          action: 'update',
          path: BUCKET_PATH,
          name: 'prod-orders',
          fields: [
            { field: 'versioning', before: true, after: false },
            { field: 'publicAccess', before: false },
          ],
          content: `# Orders bucket. Owned by the orders team.
apiVersion: backstage.io/v1alpha1
kind: Resource
metadata:
  name: prod-orders
  description: Order exports, kept for 7 years. # set by hand
  annotations:
    cloud-resources.beverts312.io/managed-by: importer
    cloud-resources.beverts312.io/source: prod-clouds
  links:
    - url: https://wiki.example.com/orders
      title: Runbook
spec:
  type: bucket
  owner: group:default/payments # moved from orders in 2026
  system: orders
  vendor: aws
  externalId: arn:aws:s3:::orders
  account: aws-prod
  region: us-east-1
  # The importer owns versioning.
  versioning: false
  encryptionKey: prod-k1
  retentionYears: 7
`,
        }),
      ]);
    });

    it('never renames a file or entity', () => {
      const renamed = BUCKET_FILE.replace(
        'name: prod-orders',
        'name: orders-exports',
      );
      const result = plan(
        [
          account,
          key,
          { ...bucket, name: 'orders-v2', spec: { versioning: false } },
        ],
        apply([], plan([account, key]).changes).concat({
          path: 'cloud-resources/custom/orders.yaml',
          content: renamed,
        }),
      );
      expect(result.changes).toEqual([
        expect.objectContaining({
          action: 'update',
          path: 'cloud-resources/custom/orders.yaml',
          name: 'orders-exports',
        }),
      ]);
    });

    it('keeps the trust and access of an identity', () => {
      const role: DiscoveredResource = {
        vendor: 'aws',
        type: 'identity',
        externalId: 'arn:aws:iam::123456789012:role/orders-api',
        name: 'orders-api',
        accountAlias: 'prod',
        account: { externalId: '123456789012' },
        spec: {
          principal: 'arn:aws:iam::123456789012:role/orders-api',
          principalType: 'role',
        },
      };
      const yours = [
        '  trustedBy:',
        '    - github: example/orders # its deploys',
        '      branch: main',
        '  access:',
        '    - resource: resource:default/prod-orders',
        '      level: read',
        '',
      ].join('\n');
      const files = apply([], plan([account, role]).changes).map(file =>
        file.path.includes('/identity/')
          ? {
              ...file,
              content: `${file.content.replace(
                'principalType: role',
                'principalType: service-account',
              )}${yours}`,
            }
          : file,
      );

      const result = plan([account, role], files);
      expect(result.changes).toEqual([
        expect.objectContaining({
          action: 'update',
          fields: [
            {
              field: 'principalType',
              before: 'service-account',
              after: 'role',
            },
          ],
          content: expect.stringContaining(yours),
        }),
      ]);
    });

    it('leaves fields listed in unmanaged-fields alone', () => {
      const pinned = BUCKET_FILE.replace(
        '    cloud-resources.beverts312.io/source: prod-clouds\n',
        '    cloud-resources.beverts312.io/source: prod-clouds\n    cloud-resources.beverts312.io/unmanaged-fields: versioning, region\n',
      );
      const files = apply([], plan([account, key]).changes).concat({
        path: BUCKET_PATH,
        content: pinned,
      });
      const result = plan(
        [
          account,
          key,
          {
            ...bucket,
            region: 'eu-west-1',
            spec: { versioning: false, publicAccess: true },
          },
        ],
        files,
      );
      expect(result.changes).toEqual([
        expect.objectContaining({
          fields: [{ field: 'publicAccess', before: false, after: true }],
        }),
      ]);
    });

    it('changes the type in place and drops the old type’s fields', () => {
      const fn: DiscoveredResource = {
        vendor: 'aws',
        type: 'function',
        externalId: 'arn:run:orders-api',
        name: 'orders-api',
        accountAlias: 'prod',
        spec: { runtime: 'nodejs22.x' },
      };
      const first = plan([fn]);
      const withSystem = apply([], first.changes).map(f => ({
        ...f,
        content: f.content.replace(
          '  owner: group:default/platform\n',
          '  owner: group:default/platform\n  system: orders\n',
        ),
      }));
      const result = plan(
        [{ ...fn, type: 'container-service', spec: { image: 'orders:1.2' } }],
        withSystem,
      );
      expect(result.changes).toEqual([
        expect.objectContaining({
          action: 'update',
          path: 'cloud-resources/aws/prod/function/prod-orders-api.yaml',
          type: 'container-service',
          previousType: 'function',
          fields: [
            { field: 'type', before: 'function', after: 'container-service' },
            { field: 'image', after: 'orders:1.2' },
            { field: 'runtime', before: 'nodejs22.x' },
          ],
        }),
      ]);
      const content = (result.changes[0] as { content: string }).content;
      expect(content).toContain('  type: container-service\n');
      expect(content).toContain('  system: orders\n');
      expect(content).toContain('  image: orders:1.2\n');
      expect(content).not.toContain('runtime');
    });

    it('leaves files written by hand alone and uses their names', () => {
      const handWritten = `apiVersion: backstage.io/v1alpha1
kind: Resource
metadata:
  name: orders-key
spec:
  type: key
  owner: group:default/security
  vendor: aws
  externalId: ${key.externalId}
`;
      const result = plan(
        [key, bucket],
        [{ path: 'cloud-resources/hand/key.yaml', content: handWritten }],
      );
      expect(result.skipped).toEqual([
        {
          key: `aws:${key.externalId}`,
          path: 'cloud-resources/hand/key.yaml',
          reason: 'the file was not created by this import config',
        },
      ]);
      expect(result.changes.map(c => c.path)).toEqual([BUCKET_PATH]);
      expect(result.changes[0]).toMatchObject({
        content: expect.stringContaining('encryptionKey: orders-key'),
      });
    });

    it('leaves files another config imported alone', () => {
      const other = BUCKET_FILE.replace('source: prod-clouds', 'source: other');
      const result = plan(
        [{ ...bucket, spec: { versioning: false } }],
        [{ path: BUCKET_PATH, content: other }],
      );
      expect(result.changes).toEqual([]);
      expect(result.skipped[0].reason).toBe(
        'the file was not created by this import config',
      );
    });

    it('does not reuse the name of any entity in the repo', () => {
      const component = `apiVersion: backstage.io/v1alpha1
kind: Resource
metadata:
  name: prod-orders
spec:
  type: database
  owner: group:default/orders
`;
      const result = plan(
        [bucket],
        [{ path: 'cloud-resources/hand/db.yaml', content: component }],
      );
      expect(result.changes[0].name).toBe('prod-orders-bucket');
    });

    it('stops on files it cannot parse', () => {
      expect(() =>
        plan([bucket], [{ path: 'cloud-resources/bad.yaml', content: 'a: [' }]),
      ).toThrow(RepoParseError);
    });
  });

  describe('deletions', () => {
    const queue = (i: number): DiscoveredResource => ({
      vendor: 'aws',
      type: 'queue',
      externalId: `arn:sqs:q${i}`,
      name: `q${i}`,
      accountAlias: 'prod',
    });
    const queues = Array.from({ length: 10 }, (_, i) => queue(i));
    const repo = apply([], plan([account, key, bucket, ...queues]).changes);
    const QUEUE_0 = 'cloud-resources/aws/prod/queue/prod-q0.yaml';

    it('deletes files whose resource is gone', () => {
      const result = plan([account, key, bucket, ...queues.slice(1)], repo);
      expect(result.changes).toEqual([
        {
          action: 'delete',
          path: QUEUE_0,
          key: 'aws:arn:sqs:q0',
          name: 'prod-q0',
          vendor: 'aws',
          type: 'queue',
        },
      ]);
    });

    it('deletes nothing of a vendor when a scope failed', () => {
      const result = plan([account, key, bucket, ...queues.slice(1)], repo, {
        overrides: {
          failures: [
            { scope: { id: 'eu-west-1' }, error: new Error('AccessDenied') },
          ],
        },
      });
      expect(result.changes).toEqual([]);
      expect(result.failedScopes).toEqual([
        { vendor: 'aws', scope: 'eu-west-1', error: 'AccessDenied' },
      ]);
      expect(result.keptFiles).toEqual([
        {
          key: 'aws:arn:sqs:q0',
          path: QUEUE_0,
          reason: 'a aws scope failed, so nothing of aws is deleted',
        },
      ]);
    });

    it('never deletes files marked import: ignore', () => {
      const frozen = repo.map(f =>
        f.path === QUEUE_0
          ? {
              ...f,
              content: f.content.replace(
                '    cloud-resources.beverts312.io/source: prod-clouds\n',
                '    cloud-resources.beverts312.io/source: prod-clouds\n    cloud-resources.beverts312.io/import: ignore\n',
              ),
            }
          : f,
      );
      const result = plan([account, key, bucket, ...queues.slice(1)], frozen);
      expect(result.changes).toEqual([]);
      expect(result.keptFiles[0].reason).toBe(
        'the file is marked import: ignore',
      );
    });

    it('only deletes types that were discovered', () => {
      const result = plan([account, key, bucket], repo, {
        overrides: { types: ['account', 'key', 'bucket'] },
      });
      expect(result.changes).toEqual([]);
    });

    it('leaves vendors without a source alone', () => {
      const result = planImport({
        config,
        discovery: { ...discovery([]), sources: [] },
        files: repo,
      });
      expect(result.changes).toEqual([]);
    });

    it('never deletes files written by hand', () => {
      const hand = {
        path: 'cloud-resources/hand/q.yaml',
        content: `apiVersion: backstage.io/v1alpha1
kind: Resource
metadata:
  name: legacy-queue
spec:
  type: queue
  owner: group:default/orders
  vendor: aws
  externalId: arn:sqs:legacy
`,
      };
      const result = plan([account, key, bucket, ...queues], [...repo, hand]);
      expect(result.changes).toEqual([]);
    });

    it('stops when too many files would go', () => {
      const run = (allowMassDelete?: boolean) =>
        plan([account, key, bucket], repo, { allowMassDelete });
      expect(() => run()).toThrow(MassDeletionError);
      expect(() => run()).toThrow(/delete 10 of 13 aws files \(77%\)/);
      expect(run(true).changes).toHaveLength(10);
    });
  });
});

it('points DNS records at the resources behind their host names', () => {
  const result = plan([
    {
      vendor: 'aws',
      type: 'load-balancer',
      externalId: 'lb',
      name: 'web',
      accountAlias: 'prod',
      spec: { dnsName: 'web-1.elb.amazonaws.com' },
    },
    {
      vendor: 'aws',
      type: 'dns-record',
      externalId: 'zone/www/CNAME',
      name: 'www.example.com CNAME',
      accountAlias: 'prod',
      spec: { recordType: 'CNAME', values: ['web-1.elb.amazonaws.com'] },
    },
  ]);
  expect(result.changes[0]).toMatchObject({
    name: 'prod-www-example-com-cname',
    content: expect.stringContaining('targets:\n    - prod-web\n'),
    unresolved: [],
  });
});
