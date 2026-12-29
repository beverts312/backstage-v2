import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { eventsServiceRef } from '@backstage/plugin-events-node';
import { mediaPermissions } from '@beverts312/backstage-plugin-media-common';
import {
  mediaStoresServiceRef,
  readMediaDefaults,
} from '@beverts312/backstage-plugin-media-node';
import { EntityBucketProvider } from './EntityBucketProvider';
import { MediaProcessor } from './MediaProcessor';
import { hasMediaRole } from './permissions';

/**
 * Adds the media processor to the catalog, the permission rule for who has access to an
 * asset, and the assets in `media.defaults.entityBucket`.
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
        events: eventsServiceRef,
        logger: coreServices.logger,
        permissionsRegistry: coreServices.permissionsRegistry,
        scheduler: coreServices.scheduler,
        stores: mediaStoresServiceRef,
      },
      async init({
        catalog,
        config,
        events,
        logger,
        permissionsRegistry,
        scheduler,
        stores,
      }) {
        catalog.addProcessor(new MediaProcessor());
        permissionsRegistry.addPermissions(mediaPermissions);
        permissionsRegistry.addPermissionRules([hasMediaRole]);
        const { entityBucket } = readMediaDefaults(config);
        if (entityBucket) {
          catalog.addEntityProvider(
            new EntityBucketProvider({
              bucket: entityBucket,
              events,
              logger,
              stores,
              taskRunner: scheduler.createScheduledTaskRunner({
                frequency: { minutes: 5 },
                timeout: { minutes: 5 },
                // It also reads the bucket by itself when it starts.
                initialDelay: { minutes: 1 },
              }),
            }),
          );
        }
      },
    });
  },
});
