import {
  Entity,
  RELATION_DEPENDENCY_OF,
  RELATION_DEPENDS_ON,
  RELATION_HAS_PART,
  RELATION_PART_OF,
  getCompoundEntityRef,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  CatalogProcessor,
  CatalogProcessorEmit,
  LocationSpec,
  processingResult,
} from '@backstage/plugin-catalog-node';
import {
  getCloudResourceSpec,
  getResourceEdges,
} from '@beverts312/backstage-plugin-cloud-resources-common';

/**
 * Validates cloud resource entities and emits relations from the typed edges
 * of their reference fields (`getResourceEdges`):
 *
 * - `spec.account` → `partOf` / `hasPart`
 * - `topic.subscribers[]` → each subscriber `dependsOn` the topic
 * - every other reference field (`network`, `subnet`, `subnets[]`,
 *   `encryptionKey`, `identity`, `deadLetterQueue`, `parent`, `triggers[]`,
 *   `origins[]`, `targets[]` and `peers[]`) → the resource `dependsOn` the
 *   referenced entity
 *
 * Each relation is emitted on both ends (`dependencyOf`, `hasPart`).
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
    const selfRef = stringifyEntityRef(self);
    const relate = (source: typeof self, type: string, target: typeof self) =>
      emit(processingResult.relation({ source, type, target }));

    for (const edge of getResourceEdges(entity)) {
      // The entity the field references, whichever way the edge points.
      const other = parseEntityRef(
        edge.source === selfRef ? edge.target : edge.source,
      );
      if (edge.field === 'account') {
        relate(self, RELATION_PART_OF, other);
        relate(other, RELATION_HAS_PART, self);
        continue;
      }
      // A topic's subscribers depend on it; otherwise the resource depends on
      // what it references.
      const [dependent, dependency] =
        edge.kind === 'publishes-to' ? [other, self] : [self, other];
      relate(dependent, RELATION_DEPENDS_ON, dependency);
      relate(dependency, RELATION_DEPENDENCY_OF, dependent);
    }

    return entity;
  }
}
