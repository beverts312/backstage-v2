import { Entity } from '@backstage/catalog-model';
import {
  hasNeighborhood,
  mayHaveAccess,
  mayUseCloudResources,
} from './filters';

const entity = (
  kind: string,
  type: string,
  relations: [string, string][] = [],
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name: 'x' },
  spec: { type },
  relations: relations.map(([relation, targetRef]) => ({
    type: relation,
    targetRef,
  })),
});

describe('mayUseCloudResources', () => {
  it.each([
    [true, entity('Resource', 'bucket')],
    [false, entity('Resource', 'printer')],
    [true, entity('System', 'x', [['hasPart', 'resource:default/db']])],
    [true, entity('System', 'x', [['hasPart', 'component:default/web']])],
    [false, entity('System', 'x', [['hasPart', 'api:default/orders']])],
    [false, entity('System', 'x')],
    [true, entity('Component', 'x', [['dependsOn', 'resource:default/db']])],
    [true, entity('Component', 'x', [['dependsOn', 'component:default/a']])],
    [false, entity('Component', 'x', [['partOf', 'system:default/a']])],
    [false, entity('Component', 'x', [['dependencyOf', 'resource:default/a']])],
    [false, entity('Group', 'x', [['hasPart', 'component:default/a']])],
  ])('is %s for %j', (expected, value) => {
    expect(mayUseCloudResources(value)).toBe(expected);
  });
});

describe('hasNeighborhood', () => {
  it.each([
    [true, entity('Resource', 'bucket')],
    [true, entity('Resource', 'subnet')],
    [false, entity('Resource', 'account')],
    [false, entity('Resource', 'network')],
    [false, entity('Resource', 'printer')],
    [true, entity('System', 'x', [['hasPart', 'resource:default/db']])],
    [false, entity('System', 'x', [['hasPart', 'component:default/web']])],
    [true, entity('Component', 'x', [['dependsOn', 'resource:default/db']])],
    [false, entity('Component', 'x', [['dependsOn', 'component:default/a']])],
    [false, entity('Group', 'x', [['hasPart', 'resource:default/a']])],
  ])('is %s for %j', (expected, value) => {
    expect(hasNeighborhood(value)).toBe(expected);
  });
});

describe('mayHaveAccess', () => {
  const identity = (spec: object) => ({
    ...entity('Resource', 'identity'),
    spec: { type: 'identity', ...spec },
  });
  it.each([
    [false, identity({})],
    [true, identity({ trustedBy: [{ service: 'lambda.amazonaws.com' }] })],
    [true, identity({ access: [{ resource: 'a', level: 'read' }] })],
    [false, entity('Resource', 'bucket')],
    [
      true,
      entity('Resource', 'bucket', [['dependencyOf', 'resource:default/role']]),
    ],
    [
      false,
      entity('Resource', 'bucket', [['dependencyOf', 'component:default/a']]),
    ],
    [
      false,
      entity('Resource', 'printer', [['dependencyOf', 'resource:default/a']]),
    ],
  ])('is %s for %j', (expected, value) => {
    expect(mayHaveAccess(value)).toBe(expected);
  });
});
