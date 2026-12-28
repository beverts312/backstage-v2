import {
  Entity,
  RELATION_DEPENDS_ON,
  RELATION_HAS_PART,
  RELATION_OWNED_BY,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { SECURITY_ENTITY_KINDS } from '@beverts312/backstage-plugin-security-common';
import type { EntityRecord } from '../database/EntityStore';

/** The kinds that are applications, and so roll up their members. */
const APPLICATION_KINDS = ['component', 'system'];

export function isApplicationKind(kind: string): boolean {
  return APPLICATION_KINDS.includes(kind.toLowerCase());
}

/** The entity fields that everything here needs. */
export const ENTITY_FIELDS = [
  'kind',
  'metadata.name',
  'metadata.namespace',
  'relations',
  'spec.type',
  'spec.vendor',
];

export function isSecurityEntityKind(kind: string): boolean {
  return SECURITY_ENTITY_KINDS.some(
    k => k.toLowerCase() === kind.toLowerCase(),
  );
}

/** The entity's ref, as it is in the database. */
export function refOf(entity: Entity): string {
  return stringifyEntityRef(entity).toLowerCase();
}

function targetsOf(entity: Entity, relationType: string): string[] {
  const refs = (entity.relations ?? [])
    .filter(relation => relation.type === relationType)
    .map(relation => relation.targetRef.toLowerCase());
  return [...new Set(refs)].sort();
}

/** The refs of an entity's owners, from its `ownedBy` relations. */
export function ownersOf(entity: Entity): string[] {
  return targetsOf(entity, RELATION_OWNED_BY);
}

/** What the plugin copies of an entity. */
export function recordOf(entity: Entity): EntityRecord {
  const read = (value: unknown) =>
    typeof value === 'string' && value ? value.toLowerCase() : undefined;
  return {
    entityRef: refOf(entity),
    ownerRefs: ownersOf(entity),
    type: read(entity.spec?.type),
    vendor: read(entity.spec?.vendor),
  };
}

/**
 * What each system and component is made of: its parts, and the resources that
 * it and its parts directly depend on. Another component that it depends on is
 * another application, so that is left out, as is what isn't in `entities`.
 */
export function applicationMembers(
  entities: Entity[],
): Array<{ applicationRef: string; entityRef: string }> {
  const byRef = new Map(entities.map(entity => [refOf(entity), entity]));
  const resourcesOf = (entity: Entity) =>
    targetsOf(entity, RELATION_DEPENDS_ON).filter(
      ref => parseEntityRef(ref).kind === 'resource',
    );

  return entities.flatMap(application => {
    if (!isApplicationKind(application.kind)) {
      return [];
    }
    const applicationRef = refOf(application);
    const parts = targetsOf(application, RELATION_HAS_PART);
    const members = new Set([...parts, ...resourcesOf(application)]);
    for (const part of parts) {
      const entity = byRef.get(part);
      if (entity) {
        resourcesOf(entity).forEach(ref => members.add(ref));
      }
    }
    members.delete(applicationRef);
    return [...members]
      .filter(ref => byRef.has(ref))
      .sort()
      .map(entityRef => ({ applicationRef, entityRef }));
  });
}
