import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { mediaPermissions } from '@beverts312/backstage-plugin-media-common';
import { mediaStoresServiceRef } from '@beverts312/backstage-plugin-media-node';
import { readIngestConfigs } from './ingest/config';
import { MediaIngestProvider } from './ingest/MediaIngestProvider';
import { MediaProcessor } from './MediaProcessor';
import { hasMediaRole } from './permissions';

/**
 * Adds the media processor to the catalog, the permission rule for who has access to
 * an asset, and the assets in the folders of `media.ingest`.
 *
 * @public
 */
export const catalogModuleMedia = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'media',
  register(reg) {
    reg.registerInit({
      deps: {
        catalog: catalogProcessingExtensionPoint,
        config: coreServices.rootConfig,
        logger: coreServices.logger,
        permissionsRegistry: coreServices.permissionsRegistry,
        scheduler: coreServices.scheduler,
        stores: mediaStoresServiceRef,
      },
      async init({
        catalog,
        config,
        logger,
        permissionsRegistry,
        scheduler,
        stores,
      }) {
        catalog.addProcessor(new MediaProcessor());
        permissionsRegistry.addPermissions(mediaPermissions);
        permissionsRegistry.addPermissionRules([hasMediaRole]);
        for (const ingest of readIngestConfigs(config, stores.listStores())) {
          catalog.addEntityProvider(
            new MediaIngestProvider({
              config: ingest,
              store: stores.store(ingest.store),
              logger,
              taskRunner: scheduler.createScheduledTaskRunner(ingest.schedule),
            }),
          );
        }
      },
    });
  },
});
