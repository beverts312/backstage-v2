import {
  Entity,
  RELATION_DEPENDENCY_OF,
  RELATION_DEPENDS_ON,
  RELATION_HAS_PART,
  RELATION_OWNED_BY,
  RELATION_OWNER_OF,
  RELATION_PART_OF,
  getCompoundEntityRef,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
import {
  CatalogProcessor,
  CatalogProcessorEmit,
  LocationSpec,
  processingResult,
} from '@backstage/plugin-catalog-node';
import { getDeviceSpec } from '@beverts312/backstage-plugin-smart-home-common';

/**
 * Validates `Device` entities, and emits these relations, each on both ends:
 *
 * - `spec.owner` → `ownedBy` / `ownerOf`
 * - `spec.system` → `partOf` / `hasPart`
 * - `spec.dependsOn[]` → `dependsOn` / `dependencyOf`
 *
 * @public
 */
export class DeviceProcessor implements CatalogProcessor {
  getProcessorName(): string {
    return 'DeviceProcessor';
  }

  async validateEntityKind(entity: Entity): Promise<boolean> {
    const parsed = getDeviceSpec(entity);
    if (parsed?.success === false) {
      throw new InputError(`Invalid device: ${parsed.errors.join('; ')}`);
    }
    return parsed !== undefined;
  }

  async postProcessEntity(
    entity: Entity,
    location: LocationSpec,
    emit: CatalogProcessorEmit,
  ): Promise<Entity> {
    const parsed = getDeviceSpec(entity);
    if (!parsed?.success) {
      return entity;
    }
    const self = getCompoundEntityRef(entity);
    const relate = (type: string, reverseType: string, ref: string) => {
      const target = parseEntityRef(ref);
      emit(processingResult.relation({ source: self, type, target }));
      emit(
        processingResult.relation({
          source: target,
          type: reverseType,
          target: self,
        }),
      );
    };

    const { dependsOn, owner, system } = parsed.data;
    relate(RELATION_OWNED_BY, RELATION_OWNER_OF, owner);
    if (system) {
      relate(RELATION_PART_OF, RELATION_HAS_PART, system);
    }
    const selfRef = stringifyEntityRef(entity);
    dependsOn.forEach((ref, i) => {
      if (ref === selfRef) {
        emit(
          processingResult.inputError(
            location,
            `spec.dependsOn.${i}: A device can't depend on itself`,
          ),
        );
        return;
      }
      relate(RELATION_DEPENDS_ON, RELATION_DEPENDENCY_OF, ref);
    });
    return entity;
  }
}
