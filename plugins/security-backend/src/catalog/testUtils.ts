import { Entity } from '@backstage/catalog-model';

/** A catalog entity with relations, such as `{ ownedBy: ['group:default/a'] }`. */
export function testEntity(
  kind: string,
  name: string,
  relations: Record<string, string[]> = {},
  extra: { annotations?: Record<string, string>; spec?: Entity['spec'] } = {},
): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind,
    metadata: { name, namespace: 'default', annotations: extra.annotations },
    spec: extra.spec,
    relations: Object.entries(relations).flatMap(([type, targets]) =>
      targets.map(targetRef => ({ type, targetRef })),
    ),
  };
}
