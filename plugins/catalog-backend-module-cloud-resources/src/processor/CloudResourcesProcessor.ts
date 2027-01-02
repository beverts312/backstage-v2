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
  ResourceEdgeKind,
  getCloudResourceSpec,
  getResourceEdges,
} from '@beverts312/backstage-plugin-cloud-resources-common';

/**
 * Edge kinds where the target depends on the source: a child account on its
 * parent, a DNS record on its zone, a file system on its server, a function on its trigger, a subscriber on its topic and a protected
 * resource on its firewall. For every other kind the source depends on the
 * target.
 */
const TARGET_DEPENDS_ON_SOURCE = new Set<ResourceEdgeKind>([
  'contains',
  'triggers',
  'publishes-to',
  'protects',
]);

/**
 * Validates cloud resource entities and emits relations from the typed edges
 * of their reference fields (`getResourceEdges`):
 *
 * - `spec.account` → `partOf` / `hasPart`
 * - `topic.subscribers[]` → each subscriber `dependsOn` the topic
 * - `firewall.appliesTo[]` → each protected resource `dependsOn` the firewall
 * - `filesystem.mounts[].by` → what mounts it `dependsOn` the file system
 * - `identity.access[].resource` → the identity `dependsOn` what it can access
 * - `identity.trustedBy[].identity` → the other identity `dependsOn` this one
 * - every other reference field (`network`, `subnet`, `subnets[]`,
 *   `networks[]`, `encryptionKey`, `identity`, `deadLetterQueue`, `parent`,
 *   `dnsZone`, `triggers[]`, `origins[]`, `targets[]`, `peers[]`, `service` and `server`) → the
 *   resource `dependsOn` the referenced entity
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
    const compound = (ref: string) =>
      ref === selfRef ? self : parseEntityRef(ref);
    const relate = (source: typeof self, type: string, target: typeof self) =>
      emit(processingResult.relation({ source, type, target }));

    for (const edge of getResourceEdges(entity)) {
      const source = compound(edge.source);
      const target = compound(edge.target);
      if (edge.field === 'account') {
        relate(target, RELATION_PART_OF, source);
        relate(source, RELATION_HAS_PART, target);
        continue;
      }
      const [dependent, dependency] = TARGET_DEPENDS_ON_SOURCE.has(edge.kind)
        ? [target, source]
        : [source, target];
      relate(dependent, RELATION_DEPENDS_ON, dependency);
      relate(dependency, RELATION_DEPENDENCY_OF, dependent);
    }

    return entity;
  }
}
