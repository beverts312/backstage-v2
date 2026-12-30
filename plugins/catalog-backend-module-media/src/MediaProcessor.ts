import {
  Entity,
  RELATION_HAS_PART,
  RELATION_OWNED_BY,
  RELATION_OWNER_OF,
  RELATION_PART_OF,
  getCompoundEntityRef,
  parseEntityRef,
} from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
import {
  CatalogProcessor,
  CatalogProcessorEmit,
  LocationSpec,
  processingResult,
} from '@backstage/plugin-catalog-node';
import {
  getMediaAssetSpec,
  isRestricted,
  RELATION_HAS_MEDIA,
  RELATION_RELATED_TO,
} from '@beverts312/backstage-plugin-media-common';

/**
 * Validates `MediaAsset` entities, writes their entity refs in full, and emits
 * these relations:
 *
 * - `spec.owner` → `ownedBy` / `ownerOf`
 * - `spec.system` → `partOf` / `hasPart`
 * - `spec.relatedTo` → `relatedTo` / `hasMedia`
 *
 * If only some people may view the asset, the relations are only on the asset
 * itself. The other end, such as its owner, would show its name to everyone.
 *
 * @public
 */
export class MediaProcessor implements CatalogProcessor {
  getProcessorName(): string {
    return 'MediaProcessor';
  }

  /**
   * Stores what the schema makes of the spec, such as refs in full and in
   * lower case, so that the catalog can be searched by them. An invalid spec
   * stays as it is, for `validateEntityKind` to report.
   */
  async preProcessEntity(entity: Entity): Promise<Entity> {
    const parsed = getMediaAssetSpec(entity);
    return parsed?.success
      ? { ...entity, spec: parsed.data as unknown as Entity['spec'] }
      : entity;
  }

  async validateEntityKind(entity: Entity): Promise<boolean> {
    const parsed = getMediaAssetSpec(entity);
    if (parsed?.success === false) {
      throw new InputError(`Invalid media asset: ${parsed.errors.join('; ')}`);
    }
    return parsed !== undefined;
  }

  async postProcessEntity(
    entity: Entity,
    _location: LocationSpec,
    emit: CatalogProcessorEmit,
  ): Promise<Entity> {
    const parsed = getMediaAssetSpec(entity);
    if (!parsed?.success) {
      return entity;
    }
    const asset = parsed.data;
    const self = getCompoundEntityRef(entity);
    const relate = (type: string, reverseType: string, ref: string) => {
      const target = parseEntityRef(ref);
      emit(processingResult.relation({ source: self, type, target }));
      if (!isRestricted(asset)) {
        emit(
          processingResult.relation({
            source: target,
            type: reverseType,
            target: self,
          }),
        );
      }
    };
    relate(RELATION_OWNED_BY, RELATION_OWNER_OF, asset.owner);
    if (asset.system) {
      relate(RELATION_PART_OF, RELATION_HAS_PART, asset.system);
    }
    for (const ref of new Set(asset.relatedTo)) {
      relate(RELATION_RELATED_TO, RELATION_HAS_MEDIA, ref);
    }
    return entity;
  }
}
