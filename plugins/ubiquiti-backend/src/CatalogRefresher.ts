import {
  AuthService,
  LoggerService,
  RootConfigService,
} from '@backstage/backend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import {
  CatalogService,
  locationSpecToMetadataName,
} from '@backstage/plugin-catalog-node';
import { REF_FIELDS } from './catalogRefs';

/** Makes the catalog read a repo soon, rather than at its next interval. */
export class CatalogRefresher {
  constructor(
    private readonly options: {
      auth: AuthService;
      catalog: CatalogService;
      config: RootConfigService;
      logger: LoggerService;
    },
  ) {}

  /** Never throws, as the catalog reads the repo later anyway. */
  async refresh(repoUrl: string): Promise<void> {
    const { auth, catalog, logger } = this.options;
    try {
      const credentials = await auth.getOwnServiceCredentials();
      const { items } = await catalog.getEntities(
        {
          filter: { kind: 'Location', 'spec.type': 'url' },
          fields: [...REF_FIELDS, 'spec'],
        },
        { credentials },
      );
      const prefix = `${repoUrl}/`.toLowerCase();
      const isInRepo = (target: unknown) =>
        String(target).toLowerCase().startsWith(prefix);
      const refs = new Set([
        ...items
          .filter(({ spec }) =>
            [spec?.target, spec?.targets].flat().some(isInRepo),
          )
          .map(location => stringifyEntityRef(location)),
        // Before the first import there is no file to find, and a location that
        // finds nothing isn't in the catalog as an entity.
        ...this.configured(isInRepo),
      ]);
      const results = await Promise.allSettled(
        [...refs].map(ref => catalog.refreshEntity(ref, { credentials })),
      );
      const failed = results.find(({ status }) => status === 'rejected');
      if (failed) {
        throw (failed as PromiseRejectedResult).reason;
      }
    } catch (error) {
      logger.warn(
        `Could not make the catalog read ${repoUrl} again: ${
          (error as Error).message
        }`,
      );
    }
  }

  /** The refs of the locations in the app config. */
  private configured(isWanted: (target: string) => boolean): string[] {
    const locations =
      this.options.config.getOptionalConfigArray('catalog.locations') ?? [];
    return locations
      .map(location => ({
        type: location.getString('type'),
        target: location.getString('target'),
      }))
      .filter(({ type, target }) => type === 'url' && isWanted(target))
      .map(location =>
        stringifyEntityRef({
          kind: 'Location',
          name: locationSpecToMetadataName(location),
        }),
      );
  }
}
