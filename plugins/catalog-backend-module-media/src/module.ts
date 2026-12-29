import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import { ScmIntegrations } from '@backstage/integration';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { eventsServiceRef } from '@backstage/plugin-events-node';
import { mediaPermissions } from '@beverts312/backstage-plugin-media-common';
import {
  MediaDeriver,
  mediaStoresServiceRef,
} from '@beverts312/backstage-plugin-media-node';
import { temporalClientServiceRef } from '@beverts312/backstage-plugin-temporal-node';
import { createGithubClient } from '@beverts312/backstage-plugin-catalog-repo-node';
import { GitWriter } from './ingest/GitWriter';
import { readIngestConfigs } from './ingest/config';
import { MediaIngestProvider } from './ingest/MediaIngestProvider';
import { ScanDeriver } from './ingest/ScanDeriver';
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
        const integrations = ScmIntegrations.fromConfig(config);
        const ingests = readIngestConfigs(config, stores.listStores());
        const deriver = new MediaDeriver({ config, temporal });
        for (const ingest of ingests) {
          const { id, store, writeTo, schedule } = ingest;
          const target =
            writeTo?.type === 'store'
              ? stores.store(writeTo.store)
              : stores.store(store);
          if (writeTo && writeTo.type !== 'git') {
            await target.checkWritable().catch(error => {
              // A disk that isn't there now may come back.
              if (error.name !== 'ServiceUnavailableError') {
                throw new InputError(
                  `Scan ${id} in media.ingest can't write its YAML: ${error.message}`,
                );
              }
              logger.warn(error.message);
            });
          }
          catalog.addEntityProvider(
            new MediaIngestProvider({
              config: ingest,
              store: stores.store(store),
              ...(writeTo?.type === 'store' && { yamlStore: target }),
              ...(writeTo?.type === 'git' && {
                git: new GitWriter({
                  config: ingest,
                  target: writeTo,
                  createClient: () =>
                    createGithubClient({ integrations, repoUrl: writeTo.url }),
                  logger,
                }),
              }),
              ...(deriver.isOn(id) && {
                deriver: new ScanDeriver({ scanId: id, deriver, logger }),
              }),
              events,
              logger,
              taskRunner: scheduler.createScheduledTaskRunner(schedule),
            }),
          );
        }
      },
    });
  },
});
