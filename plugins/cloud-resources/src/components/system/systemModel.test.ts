import { Entity } from '@backstage/catalog-model';
import { GraphEdge, ResourceGraph } from '../../graph/resourceGraph';
import { DiagramModel } from '../diagram';
import {
  buildSystemDiagram,
  hasResources,
  isWorthExpanding,
} from './systemModel';

const entity = (name: string, type: string, kind = 'Resource'): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name, namespace: 'default' },
  spec: { type },
});
const ref = (name: string) =>
  name.includes(':') ? name : `resource:default/${name}`;
const graphOf = (
  nodes: [string, Entity | undefined][],
  edges: [string, GraphEdge['kind'], string][] = [],
): ResourceGraph => ({
  nodes: nodes.map(([name, value], depth) => ({
    ref: ref(name),
    entity: value,
    depth,
  })),
  edges: edges.map(([source, kind, target]) => ({
    source: ref(source),
    kind,
    target: ref(target),
  })),
  truncated: false,
});
const outline = ({ items }: DiagramModel) =>
  items.map(item =>
    item.type === 'group'
      ? [
          item.label,
          ...(item.detail ? [item.detail] : []),
          ...item.items.map(({ id }) => id.replace(/^.*\//, '')),
        ].join(' | ')
      : item.id,
  );

const graph = graphOf(
  [
    ['db', entity('db', 'database')],
    ['key', entity('key', 'key')],
    ['net', entity('net', 'network')],
    ['queue', entity('queue', 'queue')],
    ['component:default/web', entity('web', 'service', 'Component')],
    ['cdn', entity('cdn', 'cdn')],
    ['fn', entity('fn', 'function')],
    ['ghost', undefined],
    ['ghost-key', undefined],
    ['component:default/ghost-app', undefined],
  ],
  [
    ['db', 'encrypted-by', 'key'],
    ['db', 'attached-to', 'net'],
    ['queue', 'encrypted-by', 'ghost-key'],
    ['queue', 'triggers', 'fn'],
    ['cdn', 'routes-to', 'ghost'],
  ],
);

describe('buildSystemDiagram', () => {
  it('has layers from ingress to security, in order', () => {
    const { model } = buildSystemDiagram(graph, { showSecurity: true });
    expect(outline(model)).toEqual([
      'Ingress | cdn',
      'Systems and components | web | ghost-app',
      'Compute | fn',
      'Messaging | queue',
      'Data | db',
      'Other | ghost',
      'Security | key | ghost-key',
    ]);
    const orders = model.items.map(item =>
      item.type === 'group' ? item.order! : NaN,
    );
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    // The network isn't there to be attached to.
    expect(model.edges.map(({ kind }) => kind)).toEqual([
      'encrypted-by',
      'encrypted-by',
      'triggers',
      'routes-to',
    ]);
  });

  it('has an identity in security that only another one names', () => {
    const { model } = buildSystemDiagram(
      graphOf(
        [
          ['role', entity('role', 'identity')],
          ['ghost-role', undefined],
          ['ghost-bucket', undefined],
        ],
        [
          ['ghost-role', 'runs-as', 'role'],
          ['role', 'can-access', 'ghost-bucket'],
        ],
      ),
      { showSecurity: true },
    );
    expect(outline(model)).toEqual([
      'Other | ghost-bucket',
      'Security | role | ghost-role',
    ]);
  });

  it('can have security collapsed, with how much there is', () => {
    const { model, securityCount } = buildSystemDiagram(graph, {
      showSecurity: false,
    });
    expect(securityCount).toBe(2);
    expect(outline(model)).toContain('Security | 2 resources, not shown');
    expect(model.edges.map(({ kind }) => kind)).toEqual([
      'triggers',
      'routes-to',
    ]);
  });

  it('has nothing for a network on its own', () => {
    const { model } = buildSystemDiagram(
      graphOf([['net', entity('net', 'network')]]),
      { showSecurity: true },
    );
    expect(model).toEqual({ items: [], edges: [] });
  });
});

describe('hasResources', () => {
  it('is only true with cloud resources, or refs that may be some', () => {
    const web: [string, Entity] = [
      'component:default/web',
      entity('web', 'service', 'Component'),
    ];
    expect(hasResources(graphOf([web]))).toBe(false);
    expect(hasResources(graphOf([web, ['x', entity('x', 'printer')]]))).toBe(
      false,
    );
    expect(hasResources(graphOf([web, ['db', entity('db', 'cache')]]))).toBe(
      true,
    );
    expect(hasResources(graphOf([web, ['ghost', undefined]]))).toBe(true);
  });
});

describe('isWorthExpanding', () => {
  it.each([
    ['database', true],
    ['load-balancer', true],
    ['network', false],
    ['account', false],
    ['key', false],
    ['identity', false],
  ])('%s: %s', (type, expected) => {
    expect(isWorthExpanding(entity('x', type))).toBe(expected);
  });

  it('is true for components', () => {
    expect(isWorthExpanding(entity('x', 'service', 'Component'))).toBe(true);
  });
});
