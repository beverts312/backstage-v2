import { Entity } from '@backstage/catalog-model';
import { GraphEdge, ResourceGraph } from '../../graph/resourceGraph';
import { MAX_NEIGHBORS, buildNeighborhood } from './neighborhoodModel';

const graphOf = (
  types: Record<string, string>,
  edges: [string, GraphEdge['kind'], string][],
): ResourceGraph => ({
  nodes: Object.entries(types).map(([ref, type], index) => ({
    ref,
    depth: index ? 1 : 0,
    entity: {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Resource',
      metadata: { name: ref },
      spec: { type },
    } as Entity,
  })),
  edges: edges.map(([source, kind, target]) => ({ source, kind, target })),
  truncated: false,
});

describe('buildNeighborhood', () => {
  it('has what the root has an edge with, but not its account', () => {
    const { model, total, rows } = buildNeighborhood(
      graphOf(
        {
          root: 'function',
          queue: 'queue',
          topic: 'topic',
          role: 'identity',
          account: 'account',
        },
        [
          ['queue', 'triggers', 'root'],
          ['topic', 'publishes-to', 'root'],
          ['topic', 'publishes-to', 'queue'],
          ['root', 'runs-as', 'role'],
          ['account', 'contains', 'root'],
          ['account', 'contains', 'role'],
        ],
      ),
      'root',
    );
    expect(model.items.map(({ id }) => id)).toEqual([
      'root',
      'queue',
      'topic',
      'role',
    ]);
    expect(model.edges.map(e => `${e.source} ${e.target}`)).toEqual([
      'queue root',
      'topic root',
      'root role',
    ]);
    expect({ total, rows }).toEqual({ total: 3, rows: 2 });
  });

  it('says how many there are when it leaves some out', () => {
    const users = Array.from({ length: 14 }, (_, i) => `bucket-${i}`);
    const { model, total, rows } = buildNeighborhood(
      graphOf(
        { key: 'key', ...Object.fromEntries(users.map(u => [u, 'bucket'])) },
        users.map(user => [user, 'encrypted-by', 'key']),
      ),
      'key',
    );
    expect(model.items).toHaveLength(MAX_NEIGHBORS + 1);
    expect(model.edges).toHaveLength(MAX_NEIGHBORS);
    expect({ total, rows }).toEqual({ total: 14, rows: MAX_NEIGHBORS });
  });

  it('has none for a resource on its own', () => {
    expect(
      buildNeighborhood(graphOf({ root: 'bucket' }, []), 'root').total,
    ).toBe(0);
  });
});
