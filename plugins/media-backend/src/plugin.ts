import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import { ScmIntegrations } from '@backstage/integration';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  MEDIA_PLUGIN_ID,
  mediaAssetImportPermission,
} from '@beverts312/backstage-plugin-media-common';
import { eventsServiceRef } from '@backstage/plugin-events-node';
import {
  mediaStoresServiceRef,
  readMediaDefaults,
  readMediaStoreLocations,
} from '@beverts312/backstage-plugin-media-node';
import { createStorageCostEstimator } from '@beverts312/backstage-plugin-storage-node';
import {
  readTemporalConfig,
  temporalClientServiceRef,
} from '@beverts312/backstage-plugin-temporal-node';
import { tmpdir } from 'os';
import { readSignedUrlTtl } from './config';
import { MediaEditor } from './edit/MediaEditor';
import { createEditRouter } from './edit/router';
import { EntityBucket } from './EntityBucket';
import { MediaImporter } from './import/MediaImporter';
import { createImportRouter } from './import/router';
import { createRouter } from './router';
import { createStorageRouter } from './storageRouter';
import { registerWorkflowActions } from './workflows/actions';
import { AssetWorkflows } from './workflows/AssetWorkflows';
import { readWorkflows } from './workflows/config';
import { MediaWorkflows } from './workflows/MediaWorkflows';
import { createWorkflowRouter } from './workflows/router';
import { createRunListRouter } from './workflows/runListRouter';
import { RunResults } from './workflows/RunResults';
import { createRunRouter } from './workflows/runRouter';
import { RunStore } from './workflows/RunStore';

/**
 * Backend plugin that serves the files of media assets to those who may see the
 * asset in the catalog, changes assets for those who may edit them, makes assets of files
 * in buckets, and runs workflows on assets.
 *
 * @public
 */
export const mediaPlugin = createBackendPlugin({
  pluginId: MEDIA_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        actionsRegistry: actionsRegistryServiceRef,
        auditor: coreServices.auditor,
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        database: coreServices.database,
        events: eventsServiceRef,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        scheduler: coreServices.scheduler,
        stores: mediaStoresServiceRef,
        temporal: temporalClientServiceRef,
        userInfo: coreServices.userInfo,
      },
      async init({
        actionsRegistry,
        auditor,
        auth,
        catalog,
        config,
        database,
        events,
        httpAuth,
        httpRouter,
        logger,
        permissions,
        permissionsRegistry,
        scheduler,
        stores,
        temporal,
        userInfo,
      }) {
        const defaults = readMediaDefaults(config);
        const { entityBucket } = defaults;
        const workflows = readWorkflows(config);
        const entities = entityBucket
          ? new EntityBucket({ ref: entityBucket, stores, events, logger })
          : undefined;
        const editor = new MediaEditor({
          auth,
          catalog,
          config,
          entities,
          integrations: ScmIntegrations.fromConfig(config),
          logger,
        });
        const runner =
          workflows.length && readTemporalConfig(config).connections.length
            ? new MediaWorkflows({
                logger,
                runs: await RunStore.create(database),
                temporal,
              })
            : undefined;
        const assetWorkflows = new AssetWorkflows({
          ...{ auditor, auth, catalog, editor, logger, permissions },
          ...{ runner, userInfo, workflows },
        });
        registerWorkflowActions({ actionsRegistry, assetWorkflows });
        permissionsRegistry.addPermissions([mediaAssetImportPermission]);
        httpRouter.use(
          createRouter({
            catalog,
            httpAuth,
            logger,
            stores,
            signedUrlTtl: readSignedUrlTtl(config),
          }),
        );
        httpRouter.use(
          createEditRouter({
            auditor,
            catalog,
            editor,
            httpAuth,
            permissions,
          }),
        );
        httpRouter.use(createWorkflowRouter({ assetWorkflows, httpAuth }));
        httpRouter.use(
          createRunListRouter({
            catalog,
            httpAuth,
            permissions,
            runner,
            workflows,
          }),
        );
        httpRouter.use(
          createStorageRouter({
            ...{ catalog, defaults, httpAuth, logger, permissions, stores },
            configured: readMediaStoreLocations(config),
            estimateCost: createStorageCostEstimator({ config }),
          }),
        );
        if (runner) {
          // Temporal forgets a run some time after it ended, at the earliest after a day.
          await scheduler.scheduleTask({
            id: 'media-save-run-outcomes',
            frequency: { minutes: 10 },
            timeout: { minutes: 5 },
            initialDelay: { minutes: 1 },
            scope: 'global',
            fn: () => runner.saveOutcomes(),
          });
          httpRouter.use(
            createRunRouter({
              ...{ auditor, auth, catalog, httpAuth, logger, runner, stores },
              results: new RunResults({
                ...{ defaults, editor, logger, stores },
                workDir:
                  config.getOptionalString('backend.workingDirectory') ??
                  tmpdir(),
              }),
            }),
          );
        }
        httpRouter.use(
          createImportRouter({
            auditor,
            catalog,
            httpAuth,
            importer: new MediaImporter({
              auth,
              catalog,
              entities,
              logger,
              stores,
            }),
            permissions,
            userInfo,
            workflows: runner ? workflows : [],
          }),
        );
        // The cookie lets <video>, <audio> and <img> load files.
        httpRouter.addAuthPolicy({ path: '/assets', allow: 'user-cookie' });
      },
    });
  },
});
