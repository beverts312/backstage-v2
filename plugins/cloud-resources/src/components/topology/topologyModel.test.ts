import { Entity } from '@backstage/catalog-model';
import { ResourceGraph, loadResourceGraph } from '../../graph/resourceGraph';
import { DiagramItem } from '../diagram';
import { buildTopology, filterTopology } from './topologyModel';

const ref = (name: string) => `resource:default/${name}`;
const resource = (name: string, spec: Record<string, unknown>): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name, namespace: 'default' },
  spec: spec as Entity['spec'],
});

const ENTITIES = [
  resource('acc', { type: 'account', vendor: 'aws', parent: 'org' }),
  resource('org', { type: 'account', vendor: 'aws' }),
  resource('child', { type: 'account', parent: 'acc' }),
  resource('net', { type: 'network', account: 'acc', peers: ['far'] }),
  resource('far', { type: 'network', account: 'elsewhere' }),
  resource('a1', { type: 'subnet', account: 'acc', network: 'net', zone: 'a' }),
  resource('a2', { type: 'subnet', account: 'acc', network: 'net', zone: 'a' }),
  resource('b1', { type: 'subnet', account: 'acc', network: 'net', zone: 'b' }),
  resource('c', { type: 'subnet', account: 'acc', network: 'net' }),
  resource('vm', { type: 'vm', account: 'acc', subnet: 'a1', region: 'east' }),
  resource('db', {
    type: 'database',
    account: 'acc',
    network: 'net',
    subnets: ['a1', 'a2'],
  }),
  resource('cluster', {
    type: 'cluster',
    account: 'acc',
    subnets: ['a1', 'b1'],
  }),
  resource('service', {
    type: 'container-service',
    account: 'acc',
    cluster: 'cluster',
  }),
  resource('fn', { type: 'function', account: 'acc', network: 'net' }),
  resource('igw', {
    type: 'gateway',
    gatewayType: 'internet',
    account: 'acc',
    networks: ['net'],
  }),
  resource('nat', {
    type: 'gateway',
    account: 'acc',
    networks: ['net'],
    subnet: 'c',
  }),
  resource('lb', {
    type: 'load-balancer',
    scheme: 'external',
    account: 'acc',
    network: 'net',
    targets: ['vm', 'ghost'],
  }),
  resource('ilb', {
    type: 'load-balancer',
    scheme: 'internal',
    account: 'acc',
    network: 'net',
  }),
  resource('bucket', { type: 'bucket', account: 'acc', region: 'west' }),
];

/** The graph with all of the entities, by relations to the root. */
async function graphOf(rootName: string, depth = 2): Promise<ResourceGraph> {
  const byRef = new Map(ENTITIES.map(e => [ref(e.metadata.name), e]));
  const root = byRef.get(ref(rootName))!;
  return loadResourceGraph(
    {
      getEntitiesByRefs: async ({ entityRefs }) => ({
        items: entityRefs.map(r => byRef.get(r)),
      }),
    },
    {
      ...root,
      relations: [...byRef.keys(), ref('ghost')].map(targetRef => ({
        type: 'dependencyOf',
        targetRef,
      })),
    },
    {
      depth,
      edgeKinds: ['contains', 'attached-to', 'routes-to', 'peers-with'],
    },
  );
}

const outline = (items: DiagramItem[], indent = ''): string[] =>
  items.flatMap(item =>
    item.type === 'group'
      ? [
          `${indent}[${item.kind} ${item.label}]`,
          ...outline(item.items, `${indent}  `),
        ]
      : [`${indent}${item.ref.replace('resource:default/', '')}`],
  );

describe('buildTopology', () => {
  it('nests an account down to the resources in its subnets', async () => {
    const { items } = buildTopology(await graphOf('acc'), ref('acc'));
    expect(outline(items).sort()).toEqual(
      [
        '[account acc]',
        '  [account child]',
        '  [network net]',
        '    [zone a]',
        '      [subnet a1]',
        '        vm',
        '      [subnet a2]',
        // In two subnets of one zone.
        '      db',
        '    [zone b]',
        '      [subnet b1]',
        // Without a zone.
        '    [subnet c]',
        '      nat',
        // In two zones, and what runs on it.
        '    cluster',
        '    service',
        '    fn',
        '    ilb',
        '  igw',
        '  lb',
        '  [other Not in a network]',
        '    bucket',
        // The account isn't in the catalog.
        '[account elsewhere]',
        '  [network far]',
        'ghost',
      ].sort(),
    );
  });

  it('has the root account once, without those above it', async () => {
    const { items, edges } = buildTopology(await graphOf('acc'), ref('acc'));
    expect(items[0]).toMatchObject({ id: ref('acc'), ref: ref('acc') });
    expect(edges.some(edge => edge.kind === 'contains')).toBe(false);
    expect(edges).toContainEqual({
      kind: 'routes-to',
      source: ref('lb'),
      target: ref('ghost'),
    });
  });

  it('has the account around a network', async () => {
    const { items } = buildTopology(await graphOf('net', 1), ref('net'));
    expect(items).toContainEqual(
      expect.objectContaining({ kind: 'account', ref: ref('acc') }),
    );
  });
});

describe('filterTopology', () => {
  const filtered = async (filters: Record<string, string>) => {
    const graph = await graphOf('acc');
    const specs = new Map(
      graph.nodes.map(node => [
        node.ref,
        (node.entity?.spec ?? {}) as Record<string, unknown>,
      ]),
    );
    return filterTopology(
      buildTopology(graph, ref('acc')),
      filters,
      specs,
      ref('acc'),
    );
  };

  it('keeps what matches and the groups around it', async () => {
    const { items, edges } = await filtered({ region: 'east' });
    expect(outline(items)).toEqual([
      '[account acc]',
      '  [network net]',
      '    [zone a]',
      '      [subnet a1]',
      '        vm',
    ]);
    expect(edges.map(edge => edge.source)).not.toContain(ref('lb'));
  });

  it('keeps the root if nothing matches all of the filters', async () => {
    const { items } = await filtered({ region: 'east', vendor: 'google' });
    expect(outline(items)).toEqual(['[account acc]']);
  });

  it('is the same without filters', async () => {
    const all = buildTopology(await graphOf('acc'), ref('acc'));
    expect(outline((await filtered({})).items)).toEqual(outline(all.items));
  });
});
