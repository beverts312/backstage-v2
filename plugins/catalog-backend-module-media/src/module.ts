import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { ScmIntegrations } from '@backstage/integration';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { eventsServiceRef } from '@backstage/plugin-events-node';
import { mediaPermissions } from '@beverts312/backstage-plugin-media-common';
import {
  MediaDeriver,
  mediaStoresServiceRef,
} from '@beverts312/backstage-plugin-media-node';
import { temporalClientServiceRef } from '@beverts312/backstage-plugin-temporal-node';
import { BucketScansProvider } from './ingest/BucketScansProvider';
import { readIngestConfigs } from './ingest/config';
import { MediaIngestProvider } from './ingest/MediaIngestProvider';
import { prepareScan } from './ingest/prepareScan';
import { MediaProcessor } from './MediaProcessor';
import { hasMediaRole } from './permissions';

/**
 * Adds the media processor to the catalog, the permission rule for who has access to
 * an asset, and the assets in the folders of `media.ingest` and of buckets in the catalog
 * with `spec.media.scan`.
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
        temporal: temporalClientServiceRef,
      },
      async init({
        catalog,
        config,
        events,
        logger,
        permissionsRegistry,
        scheduler,
        stores,
        temporal,
      }) {
        catalog.addProcessor(new MediaProcessor());
        permissionsRegistry.addPermissions(mediaPermissions);
        permissionsRegistry.addPermissionRules([hasMediaRole]);
        const deps = {
          stores,
          deriver: new MediaDeriver({ config, temporal, stores }),
          integrations: ScmIntegrations.fromConfig(config),
          logger,
        };
        // Those in the catalog aren't known yet, and have their own scans.
        const names = (config.getOptionalConfigArray('media.stores') ?? []).map(
          store => store.getString('name'),
        );
        for (const ingest of readIngestConfigs(config, names)) {
          catalog.addEntityProvider(
            new MediaIngestProvider({
              ...(await prepareScan(ingest, deps)),
              events,
              logger,
              taskRunner: scheduler.createScheduledTaskRunner(ingest.schedule),
            }),
          );
        }
        catalog.addEntityProvider(
          new BucketScansProvider({ ...deps, config, events, scheduler }),
        );
      },
    });
  },
});
