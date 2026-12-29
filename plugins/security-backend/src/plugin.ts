import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  SECURITY_PLUGIN_ID,
  securityPermissions,
} from '@beverts312/backstage-plugin-security-common';
import { CatalogSync, readCatalogSyncConfig } from './catalog/CatalogSync';
import { TargetResolver } from './catalog/TargetResolver';
import { EntityStore } from './database/EntityStore';
import { ExemptionStore, readMaxExemptionMs } from './database/ExemptionStore';
import { FrameworkStore } from './database/FrameworkStore';
import { applyDatabaseMigrations } from './database/migrations';
import { PolicyStore } from './database/PolicyStore';
import { PostureStore } from './database/PostureStore';
import { VulnerabilityStore } from './database/VulnerabilityStore';
import { ReportStore } from './database/ReportStore';
import {
  securityEntityPermissionResourceRef,
  securityEntityRules,
} from './permissions';
import { PostureService, readStaleAfterMs } from './posture/PostureService';
import { ReportIngestor } from './reports/ReportIngestor';
import { applyRetention, readRetentionConfig } from './reports/retention';
import { createRouter } from './router';

/**
 * Backend plugin for security policies, findings and CVEs.
 *
 * @public
 */
export const securityPlugin = createBackendPlugin({
  pluginId: SECURITY_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        auditor: coreServices.auditor,
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        database: coreServices.database,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        scheduler: coreServices.scheduler,
      },
      async init({
        auditor,
        auth,
        catalog,
        config,
        database,
        httpAuth,
        httpRouter,
        logger,
        permissions,
        permissionsRegistry,
        scheduler,
      }) {
        const { schedule, deleteRemovedAfterMs } =
          readCatalogSyncConfig(config);
        const retention = readRetentionConfig(config);
        const staleAfterMs = readStaleAfterMs(config);
        const maxDurationMs = readMaxExemptionMs(config);
        const knex = await database.getClient();
        if (!database.migrations?.skip) {
          await applyDatabaseMigrations(knex);
        }
        const entities = new EntityStore(knex);
        const policies = new PolicyStore(knex);
        const reports = new ReportStore(knex);

        // Also registers the permissions that aren't about an entity.
        permissionsRegistry.addResourceType({
          resourceRef: securityEntityPermissionResourceRef,
          permissions: securityPermissions,
          rules: Object.values(securityEntityRules),
          getResources: refs => entities.getEntities(refs),
        });

        const sync = new CatalogSync({
          auth,
          catalog,
          entities,
          logger,
          deleteRemovedAfterMs,
        });
        await scheduler.scheduleTask({
          id: 'security-catalog-refresh',
          ...schedule,
          fn: () => sync.refresh(),
        });
        await scheduler.scheduleTask({
          id: 'security-retention',
          frequency: { days: 1 },
          timeout: { minutes: 10 },
          initialDelay: { minutes: 5 },
          fn: () => applyRetention({ config: retention, logger, reports }),
        });

        httpRouter.use(
          await createRouter({
            auditor,
            exemptions: new ExemptionStore(knex, { maxDurationMs }),
            frameworks: new FrameworkStore(knex),
            vulnerabilities: new VulnerabilityStore(knex),
            httpAuth,
            permissions,
            policies,
            posture: new PostureService({
              store: new PostureStore(knex),
              staleAfterMs,
            }),
            reports: new ReportIngestor({
              policies,
              reports,
              targets: new TargetResolver({ auth, catalog, entities, logger }),
            }),
          }),
        );
        httpRouter.addAuthPolicy({
          path: '/health',
          allow: 'unauthenticated',
        });
      },
    });
  },
});
