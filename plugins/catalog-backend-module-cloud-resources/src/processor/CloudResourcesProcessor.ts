import { Entity } from '@backstage/catalog-model';
import { CatalogProcessor } from '@backstage/plugin-catalog-node';

/**
 * Validates cloud resource entities and emits relations from their reference
 * fields. Currently a pass-through; validation and relations come next.
 *
 * @public
 */
export class CloudResourcesProcessor implements CatalogProcessor {
  getProcessorName(): string {
    return 'CloudResourcesProcessor';
  }

  async preProcessEntity(entity: Entity): Promise<Entity> {
    return entity;
  }
}
