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
import { ContactsRepo } from './config';

/** Makes the catalog read the contacts soon, rather than at its next interval. */
export class CatalogRefresher {
  constructor(
    private readonly options: {
      auth: AuthService;
      catalog: CatalogService;
      config: RootConfigService;
      logger: LoggerService;
    },
  ) {}

  /** Never throws, as the catalog reads them later anyway. */
  async refresh({ url, branch, path }: ContactsRepo): Promise<void> {
    const { auth, catalog, config, logger } = this.options;
    const folder = `${url}/blob/${branch}/${path}/`;
    try {
      const refs = (config.getOptionalConfigArray('catalog.locations') ?? [])
        .map(location => ({
          type: location.getString('type'),
          target: location.getString('target'),
        }))
        .filter(
          ({ type, target }) =>
            type === 'url' &&
            target.toLowerCase().startsWith(folder.toLowerCase()),
        )
        .map(location =>
          stringifyEntityRef({
            kind: 'Location',
            name: locationSpecToMetadataName(location),
          }),
        );
      if (refs.length === 0) {
        logger.warn(`No location in catalog.locations starts with ${folder}`);
      }
      const credentials = await auth.getOwnServiceCredentials();
      await Promise.all(
        refs.map(ref => catalog.refreshEntity(ref, { credentials })),
      );
    } catch (error) {
      logger.warn(
        `Could not make the catalog read ${folder} again: ${
          (error as Error).message
        }`,
      );
    }
  }
}
