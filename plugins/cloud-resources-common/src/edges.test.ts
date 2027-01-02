import { Entity } from '@backstage/catalog-model';
import {
  RESOURCE_EDGE_FIELDS,
  RESOURCE_EDGE_KINDS,
  getResourceEdges,
} from './edges';
import { cloudResourceSchemas } from './schemas';

const resource = (
  spec: Entity['spec'],
  namespace?: string,
  kind = 'Resource',
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name: 'self', ...(namespace && { namespace }) },
  spec,
});

const show = (entity: Entity) =>
  getResourceEdges(entity).map(e => `${e.source} ${e.kind} ${e.target}`);

describe('RESOURCE_EDGE_FIELDS', () => {
  it('maps each field to exactly one known kind', () => {
    const fields = RESOURCE_EDGE_FIELDS.map(f => f.field);
    expect(new Set(fields).size).toBe(fields.length);
    for (const { kind } of RESOURCE_EDGE_FIELDS) {
      expect(RESOURCE_EDGE_KINDS).toContain(kind);
    }
  });

  it('covers every reference field in the schemas', () => {
    // A ref normalises to `resource:default/...`; anything else is not a ref.
    const refFields = new Set<string>();
    for (const schema of Object.values(cloudResourceSchemas)) {
      for (const [field, fieldSchema] of Object.entries(schema.shape)) {
        const single = fieldSchema.safeParse('x');
        const list = fieldSchema.safeParse(['x']);
        const mounts = fieldSchema.safeParse([{ by: 'x', path: '/x' }]);
        const trust = fieldSchema.safeParse([{ identity: 'x' }]);
        const access = fieldSchema.safeParse([
          { resource: 'x', level: 'read' },
        ]);
        if (
          (single.success && single.data === 'resource:default/x') ||
          (list.success &&
            Array.isArray(list.data) &&
            list.data[0] === 'resource:default/x') ||
          (mounts.success &&
            Array.isArray(mounts.data) &&
            (mounts.data[0] as any).by === 'resource:default/x') ||
          (trust.success &&
            Array.isArray(trust.data) &&
            (trust.data[0] as any).identity === 'resource:default/x') ||
          (access.success &&
            Array.isArray(access.data) &&
            (access.data[0] as any).resource === 'resource:default/x')
        ) {
          refFields.add(field);
        }
      }
    }
    expect([...refFields].sort()).toEqual(
      RESOURCE_EDGE_FIELDS.map(f => f.field).sort(),
    );
  });

  it('uses every kind', () => {
    expect(new Set(RESOURCE_EDGE_FIELDS.map(f => f.kind))).toEqual(
      new Set(RESOURCE_EDGE_KINDS),
    );
  });
});

describe('getResourceEdges', () => {
  it('has what an identity can access with the level, and which others act as it', () => {
    const edges = getResourceEdges(
      resource({
        type: 'identity',
        vendor: 'aws',
        trustedBy: [
          { service: 'lambda.amazonaws.com' },
          { github: 'example/orders', branch: 'main' },
          { identity: 'deployer' },
        ],
        access: [
          { resource: 'assets', level: 'read' },
          { resource: 'resource:other/key', level: 'admin' },
        ],
      }),
    );
    const self = 'resource:default/self';
    expect(edges).toEqual([
      {
        kind: 'runs-as',
        source: 'resource:default/deployer',
        target: self,
        field: 'trustedBy',
      },
      {
        kind: 'can-access',
        source: self,
        target: 'resource:default/assets',
        field: 'access',
        label: 'read',
      },
      {
        kind: 'can-access',
        source: self,
        target: 'resource:other/key',
        field: 'access',
        label: 'admin',
      },
    ]);
  });

  it('has the server of a file system, and what mounts it', () => {
    const mounts = [{ by: 'component:default/app', path: '/media' }];
    expect(
      show(resource({ type: 'filesystem', server: 'nas', mounts })),
    ).toEqual([
      'resource:default/nas contains resource:default/self',
      'component:default/app mounts resource:default/self',
    ]);
  });

  it.each([
    ['account', 'database', 'aws-prod', 'r:aws-prod contains r:self'],
    ['parent', 'account', 'org', 'r:org contains r:self'],
    ['dnsZone', 'dns-record', 'zone', 'r:zone contains r:self'],
    ['network', 'subnet', 'vpc', 'r:self attached-to r:vpc'],
    ['network', 'database', 'vpc', 'r:self attached-to r:vpc'],
    ['subnet', 'vm', 'private-a', 'r:self attached-to r:private-a'],
    ['encryptionKey', 'bucket', 'key', 'r:self encrypted-by r:key'],
    ['identity', 'function', 'role', 'r:self runs-as r:role'],
    ['deadLetterQueue', 'queue', 'dlq', 'r:self dead-letters-to r:dlq'],
    ['subnet', 'gateway', 'public-a', 'r:self attached-to r:public-a'],
    ['service', 'private-endpoint', 'api', 'r:self routes-to r:api'],
    ['cluster', 'container-service', 'ecs', 'r:self attached-to r:ecs'],
  ])('maps %s on a %s', async (field, type, target, expected) => {
    expect(show(resource({ type, [field]: target }))).toEqual([
      expected.replace(/r:/g, 'resource:default/'),
    ]);
  });

  it.each([
    ['subnets', 'cluster', 'r:self attached-to r:a', 'r:self attached-to r:b'],
    [
      'targets',
      'load-balancer',
      'r:self routes-to r:a',
      'r:self routes-to r:b',
    ],
    ['targets', 'dns-record', 'r:self routes-to r:a', 'r:self routes-to r:b'],
    ['origins', 'cdn', 'r:self routes-to r:a', 'r:self routes-to r:b'],
    ['peers', 'network', 'r:self peers-with r:a', 'r:self peers-with r:b'],
    ['triggers', 'function', 'r:a triggers r:self', 'r:b triggers r:self'],
    [
      'subscribers',
      'topic',
      'r:self publishes-to r:a',
      'r:self publishes-to r:b',
    ],
    ['networks', 'gateway', 'r:self attached-to r:a', 'r:self attached-to r:b'],
    ['appliesTo', 'firewall', 'r:self protects r:a', 'r:self protects r:b'],
    ['backends', 'api-gateway', 'r:self routes-to r:a', 'r:self routes-to r:b'],
    [
      'consumers',
      'stream',
      'r:self publishes-to r:a',
      'r:self publishes-to r:b',
    ],
  ])('maps each of %s on a %s', (field, type, ...expected) => {
    expect(show(resource({ type, [field]: ['a', 'b'] }))).toEqual(
      expected.map(e => e.replace(/r:/g, 'resource:default/')),
    );
  });

  it('records the field each edge comes from', () => {
    expect(
      getResourceEdges(
        resource({ type: 'function', triggers: ['topic:default/orders'] }),
      ),
    ).toEqual([
      {
        kind: 'triggers',
        source: 'topic:default/orders',
        target: 'resource:default/self',
        field: 'triggers',
      },
    ]);
  });

  it('returns edges in field order', () => {
    expect(
      show(
        resource({
          type: 'database',
          subnets: ['private-a'],
          account: 'aws-prod',
          network: 'vpc',
        }),
      ),
    ).toEqual([
      'resource:default/aws-prod contains resource:default/self',
      'resource:default/self attached-to resource:default/vpc',
      'resource:default/self attached-to resource:default/private-a',
    ]);
  });

  it("defaults refs to the entity's namespace and keeps explicit ones", () => {
    expect(
      show(
        resource(
          { type: 'vm', account: 'aws-prod', subnet: 'resource:net/private' },
          'team',
        ),
      ),
    ).toEqual([
      'resource:team/aws-prod contains resource:team/self',
      'resource:team/self attached-to resource:net/private',
    ]);
  });

  it('returns nothing for other entities and invalid specs', () => {
    expect(
      getResourceEdges(resource({ type: 'website', account: 'x' })),
    ).toEqual([]);
    expect(
      getResourceEdges(
        resource({ type: 'database', account: 'x' }, '', 'Component'),
      ),
    ).toEqual([]);
    expect(
      getResourceEdges(resource({ type: 'subnet', account: 'x', zone: '' })),
    ).toEqual([]);
  });

  it('skips values that are not refs in fields outside the schema', () => {
    expect(
      show(
        resource({
          type: 'bucket',
          subnets: 'not-a-list',
          targets: [42, '', 'lb-target'],
          parent: { name: 'x' },
        }),
      ),
    ).toEqual(['resource:default/self routes-to resource:default/lb-target']);
  });
});
