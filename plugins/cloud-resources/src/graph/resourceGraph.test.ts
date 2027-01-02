import { Entity } from '@backstage/catalog-model';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import {
  GraphEdgeKind,
  ResourceGraph,
  ResourceGraphOptions,
  loadResourceGraph,
} from './resourceGraph';

type Relations = Record<string, string[]>;

const entity = (
  kind: string,
  name: string,
  spec: Record<string, unknown>,
  relations: Relations = {},
): Entity =>
  ({
    apiVersion: 'backstage.io/v1alpha1',
    kind,
    metadata: { name, namespace: 'default' },
    spec: { owner: 'team-a', ...spec },
    relations: Object.entries(relations).flatMap(([type, targets]) =>
      targets.map(target => ({
        type,
        targetRef: target.includes(':') ? target : `resource:default/${target}`,
      })),
    ),
  } as Entity);

const resource = (
  name: string,
  spec: Record<string, unknown>,
  relations?: Relations,
) => entity('Resource', name, { vendor: 'aws', ...spec }, relations);

async function load(
  entities: Entity[],
  options?: ResourceGraphOptions,
): Promise<{ graph: ResourceGraph; requests: string[][] }> {
  const catalog = catalogApiMock({ entities });
  const spy = jest.spyOn(catalog, 'getEntitiesByRefs');
  const graph = await loadResourceGraph(catalog, entities[0], options);
  return { graph, requests: spy.mock.calls.map(([r]) => r.entityRefs) };
}

const short = (ref: string) => ref.replace('resource:default/', '');
const nodesOf = (graph: ResourceGraph) =>
  graph.nodes.map(node => `${short(node.ref)} ${node.depth}`);
const edgesOf = (graph: ResourceGraph) =>
  graph.edges.map(e => `${short(e.source)} ${e.kind} ${short(e.target)}`);

describe('loadResourceGraph', () => {
  const cdn = resource(
    'cdn',
    { type: 'cdn', origins: ['lb'] },
    { dependsOn: ['lb'] },
  );
  const lb = resource(
    'lb',
    { type: 'load-balancer', targets: ['vm'], network: 'net' },
    { dependsOn: ['vm', 'net'], dependencyOf: ['cdn'] },
  );
  const vm = resource('vm', { type: 'vm' }, { dependencyOf: ['lb'] });
  const net = resource('net', { type: 'network' }, { dependencyOf: ['lb'] });

  it('walks typed edges in both directions, nearest first', async () => {
    const { graph, requests } = await load([cdn, lb, vm, net]);
    expect(nodesOf(graph)).toEqual(['cdn 0', 'lb 1', 'net 2', 'vm 2']);
    expect(edgesOf(graph)).toEqual([
      'cdn routes-to lb',
      'lb attached-to net',
      'lb routes-to vm',
    ]);
    expect(graph.truncated).toBe(false);
    expect(requests).toHaveLength(2);

    const { graph: up } = await load([vm, cdn, lb, net]);
    expect(nodesOf(up)).toEqual(['vm 0', 'lb 1', 'net 2', 'cdn 2']);
  });

  it('has who can access a resource, at which level', async () => {
    const bucket = resource(
      'bucket',
      { type: 'bucket' },
      { dependencyOf: ['role', 'cdn'] },
    );
    const role = resource(
      'role',
      { type: 'identity', access: [{ resource: 'bucket', level: 'write' }] },
      { dependsOn: ['bucket'] },
    );
    const { graph } = await load([bucket, role, cdn], {
      depth: 1,
      edgeKinds: ['can-access'],
    });
    expect(nodesOf(graph)).toEqual(['bucket 0', 'role 1']);
    expect(graph.edges).toEqual([
      {
        kind: 'can-access',
        source: 'resource:default/role',
        target: 'resource:default/bucket',
        label: 'write',
      },
    ]);
  });

  it('stops at the depth', async () => {
    const { graph, requests } = await load([cdn, lb, vm, net], { depth: 1 });
    expect(nodesOf(graph)).toEqual(['cdn 0', 'lb 1']);
    expect(requests).toHaveLength(1);
    const { graph: none, requests: noRequests } = await load([cdn, lb], {
      depth: 0,
    });
    expect(nodesOf(none)).toEqual(['cdn 0']);
    expect(noRequests).toEqual([]);
  });

  it('does not go on from entities that are not to be expanded', async () => {
    const { graph } = await load([cdn, lb, vm, net], {
      shouldExpand: e => e.metadata.name !== 'lb',
    });
    expect(nodesOf(graph)).toEqual(['cdn 0', 'lb 1']);
    // The root always is.
    const { graph: fromLb } = await load([lb, cdn, vm, net], {
      shouldExpand: () => false,
    });
    expect(fromLb.nodes).toHaveLength(4);
  });

  it('does not connect through an entity that is not to be expanded', async () => {
    const account = resource('acc', { type: 'account' });
    const fn = resource(
      'fn',
      { type: 'function', account: 'acc', triggers: ['queue'] },
      { dependsOn: ['queue'] },
    );
    const queue = resource('queue', { type: 'queue', account: 'acc' });
    const root = resource(
      'net',
      { type: 'network', account: 'acc' },
      { dependencyOf: ['fn'] },
    );
    const { graph } = await load(
      [
        root,
        account,
        { ...fn, spec: { ...fn.spec, network: 'net' } } as Entity,
        queue,
      ],
      {
        edgeKinds: ['contains', 'attached-to'],
        shouldExpand: e => e.spec?.type !== 'account',
      },
    );
    expect(nodesOf(graph)).toEqual(['net 0', 'acc 1', 'fn 1']);
  });

  it('follows and returns only the given kinds of edge', async () => {
    const { graph } = await load([lb, cdn, vm, net], {
      edgeKinds: ['routes-to'],
    });
    expect(nodesOf(graph)).toEqual(['lb 0', 'vm 1', 'cdn 1']);
    expect(edgesOf(graph)).toEqual(['lb routes-to vm', 'cdn routes-to lb']);
  });

  it('does not show a left out edge as a plain dependency', async () => {
    const { graph } = await load([lb, cdn, vm, net], {
      edgeKinds: ['depends-on'],
    });
    expect(nodesOf(graph)).toEqual(['lb 0']);
    expect(graph.edges).toEqual([]);
  });

  it('has nodes without an entity for refs not in the catalog', async () => {
    const { graph } = await load([lb, net]);
    expect(nodesOf(graph)).toEqual(['lb 0', 'net 1', 'vm 1', 'cdn 1']);
    expect(graph.nodes.map(node => !!node.entity)).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(edgesOf(graph)).toEqual([
      'lb attached-to net',
      'lb routes-to vm',
      // Only the CDN's own spec would say what kind of edge this is.
      'cdn depends-on lb',
    ]);
  });

  it('has one edge for networks that both declare their peering', async () => {
    const { graph } = await load([
      resource('a', { type: 'network', peers: ['b'] }, { dependsOn: ['b'] }),
      resource('b', { type: 'network', peers: ['a'] }, { dependsOn: ['a'] }),
    ]);
    expect(edgesOf(graph)).toEqual(['a peers-with b']);
  });

  it('keeps edges in cycles, and both ways when they differ', async () => {
    const { graph } = await load([
      resource('q', { type: 'queue', deadLetterQueue: 'r' }),
      resource('r', { type: 'queue', deadLetterQueue: 'q' }),
    ]);
    expect(edgesOf(graph)).toEqual([
      'q dead-letters-to r',
      'r dead-letters-to q',
    ]);
  });

  it('only loads what an account contains when that is asked for', async () => {
    const account = resource('acc', { type: 'account' }, { hasPart: ['db'] });
    const db = resource('db', { type: 'database', account: 'acc' });
    const { graph } = await load([account, db]);
    expect(edgesOf(graph)).toEqual(['acc contains db']);

    const { graph: without, requests } = await load([account, db], {
      edgeKinds: ['routes-to'],
    });
    expect(nodesOf(without)).toEqual(['acc 0']);
    expect(requests).toEqual([]);
  });

  it('goes from a system through its components to their resources', async () => {
    const system = entity(
      'System',
      'shop',
      {},
      {
        hasPart: ['component:default/web', 'api:default/orders', 'other'],
        ownedBy: ['group:default/team-a'],
      },
    );
    const web = entity(
      'Component',
      'web',
      { type: 'service' },
      { partOf: ['system:default/shop'], dependsOn: ['db', 'other'] },
    );
    const db = resource(
      'db',
      { type: 'database' },
      { dependencyOf: ['component:default/web'] },
    );
    // Not one of the cloud resource types.
    const other = entity('Resource', 'other', { type: 'printer' });
    const { graph } = await load([system, web, db, other]);
    expect(nodesOf(graph)).toEqual([
      'system:default/shop 0',
      'component:default/web 1',
      'db 2',
    ]);
    expect(edgesOf(graph)).toEqual([
      'system:default/shop has-part component:default/web',
      'component:default/web depends-on db',
    ]);

    // Not from a component up to its system.
    const { graph: fromDb } = await load([db, system, web, other]);
    expect(nodesOf(fromDb)).toEqual(['db 0', 'component:default/web 1']);
  });

  it('loads 200 nodes with one request for each level', async () => {
    // A tree of functions that trigger each other, 6 to a parent: 1 + 6 + 36
    // + 157.
    const name = (i: number) => `f${i}`;
    const parentOf = (i: number) => Math.floor((i - 1) / 6);
    const entities = Array.from({ length: 200 }, (_, i) =>
      resource(
        name(i),
        { type: 'function', ...(i && { triggers: [name(parentOf(i))] }) },
        {
          dependsOn: i ? [name(parentOf(i))] : [],
          dependencyOf: Array.from({ length: 6 }, (_c, c) => i * 6 + c + 1)
            .filter(child => child < 200)
            .map(name),
        },
      ),
    );
    const { graph, requests } = await load(entities, { depth: 3 });
    expect(graph.nodes).toHaveLength(200);
    expect(graph.edges).toHaveLength(199);
    expect(graph.truncated).toBe(false);
    expect(requests).toHaveLength(3);
    // Nothing is asked for twice.
    expect(new Set(requests.flat()).size).toBe(requests.flat().length);

    const { graph: capped } = await load(entities, { depth: 3, maxNodes: 50 });
    expect(capped.nodes).toHaveLength(50);
    expect(capped.edges).toHaveLength(49);
    expect(capped.truncated).toBe(true);
  });

  it('follows a kind of edge declared by the other end', async () => {
    const kinds: GraphEdgeKind[] = ['encrypted-by'];
    const { graph } = await load(
      [
        resource('key', { type: 'key' }, { dependencyOf: ['bucket'] }),
        resource('bucket', { type: 'bucket', encryptionKey: 'key' }),
      ],
      { edgeKinds: kinds },
    );
    expect(edgesOf(graph)).toEqual(['bucket encrypted-by key']);
  });
});
