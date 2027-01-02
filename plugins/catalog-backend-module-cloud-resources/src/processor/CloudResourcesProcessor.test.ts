import { Entity } from '@backstage/catalog-model';
import {
  CatalogProcessorResult,
  LocationSpec,
} from '@backstage/plugin-catalog-node';
import { CloudResourcesProcessor } from './CloudResourcesProcessor';

const location: LocationSpec = { type: 'url', target: 'https://example.com/x' };

const resource = (
  spec: Record<string, unknown>,
  namespace?: string,
  kind = 'Resource',
): Entity =>
  ({
    apiVersion: 'backstage.io/v1alpha1',
    kind,
    metadata: { name: 'self', ...(namespace && { namespace }) },
    spec,
  } as Entity);

async function run(entity: Entity) {
  const results: CatalogProcessorResult[] = [];
  const out = await new CloudResourcesProcessor().postProcessEntity(
    entity,
    location,
    r => results.push(r),
  );
  const show = (ref: { kind: string; namespace: string; name: string }) =>
    `${ref.kind.toLowerCase()}:${ref.namespace}/${ref.name}`;
  const relations = results.flatMap(r =>
    r.type === 'relation'
      ? [
          `${show(r.relation.source)} ${r.relation.type} ${show(
            r.relation.target,
          )}`,
        ]
      : [],
  );
  const errors = results.flatMap(r => (r.type === 'error' ? [r.error] : []));
  return { out, results, relations, errors };
}

describe('CloudResourcesProcessor', () => {
  it('has a name', () => {
    expect(new CloudResourcesProcessor().getProcessorName()).toBe(
      'CloudResourcesProcessor',
    );
  });

  describe('entities it leaves alone', () => {
    it.each([
      ['an unknown type', resource({ type: 'website', account: 'x' })],
      [
        'another kind',
        resource({ type: 'database', account: 'x' }, '', 'Component'),
      ],
      ['a missing spec', { ...resource({}), spec: undefined } as Entity],
    ])('ignores %s', async (_, entity) => {
      const { out, results } = await run(entity);
      expect(out).toBe(entity);
      expect(results).toEqual([]);
    });

    it('does not report problems in unrelated specs', async () => {
      const { results } = await run(resource({ type: 'website', region: 42 }));
      expect(results).toEqual([]);
    });
  });

  describe('relations', () => {
    it('relates an identity to what it can access and who may act as it', async () => {
      const { relations } = await run(
        resource({
          type: 'identity',
          trustedBy: [
            { github: 'example/orders', branch: 'main' },
            { identity: 'deployer' },
          ],
          access: [{ resource: 'assets', level: 'read' }],
        }),
      );
      expect(relations).toEqual([
        'resource:default/deployer dependsOn resource:default/self',
        'resource:default/self dependencyOf resource:default/deployer',
        'resource:default/self dependsOn resource:default/assets',
        'resource:default/assets dependencyOf resource:default/self',
      ]);
    });

    it('emits partOf / hasPart for the account', async () => {
      const { relations } = await run(
        resource({ type: 'database', account: 'aws-prod' }),
      );
      expect(relations).toEqual([
        'resource:default/self partOf resource:default/aws-prod',
        'resource:default/aws-prod hasPart resource:default/self',
      ]);
    });

    it.each([
      ['network', 'database', 'prod-vpc'],
      ['subnet', 'vm', 'prod-subnet'],
      ['encryptionKey', 'bucket', 'main-key'],
      ['identity', 'function', 'fn-role'],
      ['deadLetterQueue', 'queue', 'dlq'],
      ['parent', 'account', 'org'],
      ['service', 'private-endpoint', 'orders-api'],
      ['cluster', 'container-service', 'ecs-prod'],
    ])('emits dependsOn / dependencyOf for %s', async (field, type, target) => {
      const { relations } = await run(resource({ type, [field]: target }));
      expect(relations).toEqual([
        `resource:default/self dependsOn resource:default/${target}`,
        `resource:default/${target} dependencyOf resource:default/self`,
      ]);
    });

    it.each([
      ['triggers', 'function'],
      ['origins', 'cdn'],
      ['targets', 'load-balancer'],
      ['peers', 'network'],
      ['subnets', 'database'],
      ['networks', 'gateway'],
      ['backends', 'api-gateway'],
    ])('emits dependsOn / dependencyOf for each of %s', async (field, type) => {
      const { relations } = await run(resource({ type, [field]: ['a', 'b'] }));
      expect(relations).toEqual([
        'resource:default/self dependsOn resource:default/a',
        'resource:default/a dependencyOf resource:default/self',
        'resource:default/self dependsOn resource:default/b',
        'resource:default/b dependencyOf resource:default/self',
      ]);
    });

    it('makes topic subscribers depend on the topic', async () => {
      const { relations } = await run(
        resource({
          type: 'topic',
          subscribers: ['queue:default/orders', 'function:default/handler'],
        }),
      );
      expect(relations).toEqual([
        'queue:default/orders dependsOn resource:default/self',
        'resource:default/self dependencyOf queue:default/orders',
        'function:default/handler dependsOn resource:default/self',
        'resource:default/self dependencyOf function:default/handler',
      ]);
    });

    it('makes stream consumers depend on the stream', async () => {
      const { relations } = await run(
        resource({ type: 'stream', consumers: ['order-handler'] }),
      );
      expect(relations).toEqual([
        'resource:default/order-handler dependsOn resource:default/self',
        'resource:default/self dependencyOf resource:default/order-handler',
      ]);
    });

    it('makes the resources a firewall applies to depend on it', async () => {
      const { relations } = await run(
        resource({ type: 'firewall', appliesTo: ['prod-alb'] }),
      );
      expect(relations).toEqual([
        'resource:default/prod-alb dependsOn resource:default/self',
        'resource:default/self dependencyOf resource:default/prod-alb',
      ]);
    });

    it('keeps an explicit kind and namespace', async () => {
      const { relations } = await run(
        resource(
          { type: 'database', account: 'resource:other/aws-prod' },
          'team',
        ),
      );
      expect(relations[0]).toBe(
        'resource:team/self partOf resource:other/aws-prod',
      );
    });

    it("defaults references to the entity's namespace", async () => {
      const { relations } = await run(
        resource({ type: 'database', account: 'aws-prod' }, 'team'),
      );
      expect(relations).toEqual([
        'resource:team/self partOf resource:team/aws-prod',
        'resource:team/aws-prod hasPart resource:team/self',
      ]);
    });

    it('relates a file system to its server and to what mounts it', async () => {
      const { relations } = await run(
        resource({
          type: 'filesystem',
          server: 'nas',
          mounts: [{ by: 'component:default/app', path: '/media' }],
        }),
      );
      expect(relations).toEqual([
        'resource:default/self dependsOn resource:default/nas',
        'resource:default/nas dependencyOf resource:default/self',
        'component:default/app dependsOn resource:default/self',
        'resource:default/self dependencyOf component:default/app',
      ]);
    });

    it('emits nothing for a resource with no references', async () => {
      const { relations, errors } = await run(
        resource({ type: 'database', engine: 'postgres', owner: 'team-a' }),
      );
      expect(relations).toEqual([]);
      expect(errors).toEqual([]);
    });
  });

  describe('validation', () => {
    it('reports malformed known fields and emits no relations', async () => {
      const { out, errors, relations } = await run(
        resource({
          type: 'subnet',
          account: 'aws-prod',
          visibility: 'hidden',
        }),
      );
      expect(out.spec?.visibility).toBe('hidden');
      expect(relations).toEqual([]);
      expect(errors).toHaveLength(1);
      expect(errors[0].message).toMatch(/Invalid subnet resource/);
      expect(errors[0].message).toMatch(/spec\.visibility/);
    });

    it('says which entry of an identity is wrong', async () => {
      const { relations, errors } = await run(
        resource({
          type: 'identity',
          vendor: 'google',
          account: 'google-shop',
          trustedBy: [
            { github: 'example/orders', branch: 'main' },
            { github: 'example/orders' },
          ],
          access: [{ resource: 'assets', level: 'owner' }],
        }),
      );
      expect(relations).toEqual([]);
      expect(errors).toHaveLength(1);
      expect(errors[0].message).toContain(
        'spec.trustedBy.1: github needs either branch, or anyBranch: true',
      );
      expect(errors[0].message).toContain('spec.access.0.level: ');
    });

    it('lists every problem', async () => {
      const { errors } = await run(
        resource({ type: 'cache', engine: 'mongo', region: '' }),
      );
      expect(errors[0].message).toMatch(/spec\.engine/);
      expect(errors[0].message).toMatch(/spec\.region/);
    });

    it('allows unknown fields and vendors', async () => {
      const { errors } = await run(
        resource({ type: 'vm', vendor: 'hetzner', somethingElse: { a: 1 } }),
      );
      expect(errors).toEqual([]);
    });
  });
});
