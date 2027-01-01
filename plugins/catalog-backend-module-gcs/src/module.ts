import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { eventsServiceRef } from '@backstage/plugin-events-node';
import { gcsServiceRef } from '@beverts312/backstage-plugin-gcs-node';
import { readGcsProviderConfigs } from './config';
import { GcsEntityProvider } from './GcsEntityProvider';

// Kinds that decide who can sign in, and what they may do.
const SENSITIVE_KINDS = ['user', 'group'];

/**
 * Adds the entities in the buckets of `catalog.providers.gcs` to the catalog.
 *
 * @public
 */
export const catalogModuleGcs = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'gcs',
  register(reg) {
    reg.registerInit({
      deps: {
        catalog: catalogProcessingExtensionPoint,
        config: coreServices.rootConfig,
        events: eventsServiceRef,
        gcs: gcsServiceRef,
        logger: coreServices.logger,
        scheduler: coreServices.scheduler,
      },
      async init({ catalog, config, events, gcs, logger, scheduler }) {
        for (const provider of readGcsProviderConfigs(
          config,
          gcs.listBuckets(),
        )) {
          const sensitive = provider.allow
            .map(({ kind }) => kind)
            .filter(kind => SENSITIVE_KINDS.includes(kind.toLowerCase()));
          if (sensitive.length) {
            logger.warn(
              `catalog.providers.gcs.${provider.id} allows ${sensitive.join(
                ' and ',
              )}: whoever can write to bucket ${
                provider.bucket
              } can change who can sign in and what they may do`,
            );
          }
          catalog.addEntityProvider(
            new GcsEntityProvider({
              config: provider,
              events,
              gcs,
              logger,
              taskRunner: scheduler.createScheduledTaskRunner(
                provider.schedule,
              ),
            }),
          );
        }
      },
    });
  },
});
