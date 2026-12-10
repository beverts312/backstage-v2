import {
  Entity,
  RELATION_DEPENDENCY_OF,
  RELATION_DEPENDS_ON,
  RELATION_HAS_PART,
  RELATION_PART_OF,
  getCompoundEntityRef,
  parseEntityRef,
} from '@backstage/catalog-model';
import {
  CatalogProcessor,
  CatalogProcessorEmit,
  LocationSpec,
  processingResult,
} from '@backstage/plugin-catalog-node';
import { getCloudResourceSpec } from '@beverts312/backstage-plugin-cloud-resources-common';

/** Fields whose value is a reference the resource depends on. */
const DEPENDS_ON_FIELDS = [
  'network',
  'subnet',
  'encryptionKey',
  'identity',
  'deadLetterQueue',
  'parent',
] as const;

/** List fields whose values are references the resource depends on. */
const DEPENDS_ON_LIST_FIELDS = [
  'triggers',
  'origins',
  'targets',
  'peers',
] as const;

/**
 * Validates cloud resource entities and emits relations from their reference
 * fields:
 *
 * - `spec.account` → `partOf` / `hasPart`
 * - `network`, `subnet`, `encryptionKey`, `identity`, `deadLetterQueue`,
 *   `parent`, `triggers[]`, `origins[]`, `targets[]` and `peers[]` →
 *   `dependsOn` / `dependencyOf`
 * - `topic.subscribers[]` → each subscriber `dependsOn` the topic
 *
 * Only `Resource` entities with a cloud resource `spec.type` are touched.
 * References default to `kind: Resource` and the entity's own namespace.
 *
 * @public
 */
export class CloudResourcesProcessor implements CatalogProcessor {
  getProcessorName(): string {
    return 'CloudResourcesProcessor';
  }

  async postProcessEntity(
    entity: Entity,
    location: LocationSpec,
    emit: CatalogProcessorEmit,
  ): Promise<Entity> {
    const parsed = getCloudResourceSpec(entity);
    if (!parsed) {
      return entity;
    }
    if (!parsed.success) {
      const problems = parsed.error.issues
        .map(issue => `spec.${issue.path.join('.')}: ${issue.message}`)
        .join('; ');
      emit(
        processingResult.inputError(
          location,
          `Invalid ${entity.spec?.type} resource: ${problems}`,
        ),
      );
      return entity;
    }

    const self = getCompoundEntityRef(entity);
    // Parsed here rather than taken from the validated spec, which would
    // resolve refs in the `default` namespace instead of the entity's own.
    const spec = entity.spec as Record<string, unknown>;
    const ref = (value: unknown) =>
      parseEntityRef(value as string, {
        defaultKind: 'resource',
        defaultNamespace: self.namespace,
      });
    const relate = (source: typeof self, type: string, target: typeof self) =>
      emit(processingResult.relation({ source, type, target }));
    const dependsOn = (dependent: typeof self, dependency: typeof self) => {
      relate(dependent, RELATION_DEPENDS_ON, dependency);
      relate(dependency, RELATION_DEPENDENCY_OF, dependent);
    };

    if (spec.account !== undefined) {
      const account = ref(spec.account);
      relate(self, RELATION_PART_OF, account);
      relate(account, RELATION_HAS_PART, self);
    }
    for (const field of DEPENDS_ON_FIELDS) {
      if (spec[field] !== undefined) {
        dependsOn(self, ref(spec[field]));
      }
    }
    for (const field of DEPENDS_ON_LIST_FIELDS) {
      for (const value of (spec[field] as unknown[] | undefined) ?? []) {
        dependsOn(self, ref(value));
      }
    }
    for (const value of (spec.subscribers as unknown[] | undefined) ?? []) {
      dependsOn(ref(value), self);
    }

    return entity;
  }
}
