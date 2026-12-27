import { Entity } from '@backstage/catalog-model';
import { UbiquitiProcessor } from './UbiquitiProcessor';

const SITE = 'resource:default/ubiquiti-site-home-default';

async function process(entity: { kind: string; name: string; site?: string }) {
  const emit = jest.fn();
  const input: Entity = {
    apiVersion: 'backstage.io/v1alpha1',
    kind: entity.kind,
    metadata: {
      name: entity.name,
      namespace: 'default',
      ...(entity.site !== undefined && {
        annotations: { 'ubiquiti.beverts312.io/site': entity.site },
      }),
    },
  };
  const location = { type: 'url', target: 'https://github.example/a.yaml' };
  expect(
    await new UbiquitiProcessor().postProcessEntity(input, location, emit),
  ).toBe(input);
  return emit.mock.calls.map(([result]) => result);
}

describe('UbiquitiProcessor', () => {
  it.each(['Resource', 'Component', 'System', 'Place'])(
    'relates a %s to its site, in both directions',
    async kind => {
      const self = { kind, namespace: 'default', name: 'tv' };
      const site = {
        kind: 'resource',
        namespace: 'default',
        name: 'ubiquiti-site-home-default',
      };
      expect(await process({ kind, name: 'tv', site: SITE })).toEqual([
        {
          type: 'relation',
          relation: { source: self, type: 'dependsOn', target: site },
        },
        {
          type: 'relation',
          relation: { source: site, type: 'dependencyOf', target: self },
        },
      ]);
    },
  );

  it('leaves other entities alone', async () => {
    expect(await process({ kind: 'Resource', name: 'tv' })).toEqual([]);
  });

  it.each([
    ['malformed', 'resource:'],
    ['of another kind', 'group:default/home'],
    ['the entity itself', 'resource:default/tv'],
  ])('reports a ref that is %s', async (_, site) => {
    const results = await process({ kind: 'Resource', name: 'tv', site });
    expect(results).toHaveLength(1);
    expect(results[0].type).toBe('error');
    expect(results[0].error.message).toMatch(/ubiquiti\.beverts312\.io\/site/);
  });
});
