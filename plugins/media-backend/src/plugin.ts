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
  mediaCollectionCreatePermission,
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
import { createCollectionRouter } from './collections/router';
import { readSignedUrlTtl } from './config';
import { MediaEditor } from './edit/MediaEditor';
import { createEditRouter } from './edit/router';
import { EntityBucket } from './EntityBucket';
import { MediaImporter } from './import/MediaImporter';
import { createImportAccess } from './import/access';
import { ImportJobs } from './import/ImportJobs';
import { ImportJobStore } from './import/ImportJobStore';
import { createImportJobRouter } from './import/jobRouter';
import { createImportRouter } from './import/router';
import { createRouter } from './router';
import { getLibraryPaths } from './scan/library';
import { MediaScanner } from './scan/MediaScanner';
import { createScanRouter } from './scan/router';
import { ScanStore } from './scan/ScanStore';
import { createStorageRouter } from './storageRouter';
import { registerWorkflowActions } from './workflows/actions';
import { AutomaticRuns } from './workflows/AutomaticRuns';
import { AssetWorkflows } from './workflows/AssetWorkflows';
import { readWorkflows } from './workflows/config';
import { MediaWorkflows } from './workflows/MediaWorkflows';
import { PendingRunStore } from './workflows/PendingRunStore';
import { createWorkflowRouter } from './workflows/router';
import { createRunListRouter } from './workflows/runListRouter';
import { RunResults } from './workflows/RunResults';
import { createRunRouter } from './workflows/runRouter';
import { RunStore } from './workflows/RunStore';

/**
 * Backend plugin that serves the files of media assets to those who may see the
 * asset in the catalog, changes assets for those who may edit them, makes assets of files
 * in buckets, creates collections, scans buckets for such files, and runs workflows on assets.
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
        lifecycle: coreServices.lifecycle,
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
        lifecycle,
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
        const configured = readMediaStoreLocations(config);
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
        const automaticRuns =
          runner &&
          new AutomaticRuns({
            ...{ auditor, auth, catalog, logger, runner, stores, workflows },
            pending: await PendingRunStore.create(database),
          });
        const assetWorkflows = new AssetWorkflows({
          ...{ auditor, auth, catalog, editor, logger, permissions },
          ...{ runner, userInfo, workflows },
        });
        registerWorkflowActions({ actionsRegistry, assetWorkflows });
        permissionsRegistry.addPermissions([
          mediaAssetImportPermission,
          mediaCollectionCreatePermission,
        ]);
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
        httpRouter.use(
          createCollectionRouter({
            ...{
              auditor,
              auth,
              catalog,
              entities,
              httpAuth,
              logger,
              permissions,
            },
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
            configured,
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
          await scheduler.scheduleTask({
            id: 'media-start-automatic-runs',
            frequency: { minutes: 1 },
            timeout: { minutes: 5 },
            initialDelay: { seconds: 20 },
            scope: 'global',
            fn: signal => automaticRuns!.startPending(signal),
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
        const scans = await ScanStore.create(database);
        const scanner = new MediaScanner({
          ...{ auth, catalog, configured, defaults, logger, scans, stores },
        });
        lifecycle.addShutdownHook(() => scanner.shutDown());
        await scheduler.scheduleTask({
          id: 'media-maintain-scans',
          frequency: { minutes: 1 },
          timeout: { minutes: 1 },
          initialDelay: { seconds: 30 },
          scope: 'global',
          fn: () => scanner.maintain(),
        });
        const access = createImportAccess({ catalog, httpAuth, permissions });
        const importer = new MediaImporter({
          ...{ auth, automaticRuns, catalog, entities, logger, stores },
          forget: (bucket, paths) => scans.forget(bucket, paths),
        });
        const jobs = await ImportJobStore.create(database);
        const importJobs = new ImportJobs({
          ...{ auditor, importer, jobs, logger },
          getLibrary: bucket =>
            getLibraryPaths({ auth, catalog, configured, stores }, bucket),
        });
        lifecycle.addShutdownHook(() => importJobs.shutDown());
        await scheduler.scheduleTask({
          id: 'media-maintain-import-jobs',
          frequency: { minutes: 1 },
          timeout: { minutes: 1 },
          initialDelay: { seconds: 30 },
          scope: 'global',
          fn: () => importJobs.maintain(),
        });
        httpRouter.use(
          createImportJobRouter({
            ...{ access, auditor, catalog, importer, importJobs, jobs },
            ...{ userInfo, workflows: runner ? workflows : [] },
          }),
        );
        httpRouter.use(
          createScanRouter({
            ...{ access, auditor, catalog, importer, scanner, scans },
          }),
        );
        httpRouter.use(
          createImportRouter({
            access,
            auditor,
            automaticRuns,
            catalog,
            importer,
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
