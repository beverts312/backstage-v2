import {
  Entity,
  getCompoundEntityRef,
  parseEntityRef,
  RELATION_DEPENDENCY_OF,
  RELATION_DEPENDS_ON,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  CatalogProcessor,
  CatalogProcessorEmit,
  LocationSpec,
  processingResult,
} from '@backstage/plugin-catalog-node';
import {
  getAnnotatedUbiquitiSite,
  UBIQUITI_SITE_ANNOTATION,
} from '@beverts312/backstage-plugin-ubiquiti-common';

/**
 * Relates an entity of any kind to the site in its
 * `ubiquiti.beverts312.io/site` annotation: the entity `dependsOn` the site,
 * and the site is a `dependencyOf` the entity.
 *
 * @public
 */
export class UbiquitiProcessor implements CatalogProcessor {
  getProcessorName(): string {
    return 'UbiquitiProcessor';
  }

  async postProcessEntity(
    entity: Entity,
    location: LocationSpec,
    emit: CatalogProcessorEmit,
  ): Promise<Entity> {
    try {
      const siteRef = getAnnotatedUbiquitiSite(entity);
      if (siteRef === stringifyEntityRef(entity)) {
        throw new Error("a site can't belong to itself");
      }
      if (siteRef) {
        const source = getCompoundEntityRef(entity);
        const target = parseEntityRef(siteRef);
        emit(
          processingResult.relation({
            source,
            type: RELATION_DEPENDS_ON,
            target,
          }),
        );
        emit(
          processingResult.relation({
            source: target,
            type: RELATION_DEPENDENCY_OF,
            target: source,
          }),
        );
      }
    } catch (error) {
      emit(
        processingResult.inputError(
          location,
          `metadata.annotations.${UBIQUITI_SITE_ANNOTATION}: ${
            (error as Error).message
          }`,
        ),
      );
    }
    return entity;
  }
}
