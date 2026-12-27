import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import {
  UBIQUITI_PLUGIN_ID,
  ubiquitiPermissions,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { ScmIntegrations } from '@backstage/integration';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  readUbiquitiCatalogRepo,
  ubiquitiServiceRef,
} from '@beverts312/backstage-plugin-ubiquiti-node';
import { CatalogRepoReader } from './CatalogRepoReader';
import { ClientMatcher } from './ClientMatcher';
import { createRouter } from './router';

/**
 * Backend plugin to see the live status of the sites on the consoles in
 * `ubiquiti.consoles`, and the clients that are connected to them.
 *
 * @public
 */
export const ubiquitiPlugin = createBackendPlugin({
  pluginId: UBIQUITI_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        ubiquiti: ubiquitiServiceRef,
      },
      async init({
        auth,
        catalog,
        config,
        httpRouter,
        permissionsRegistry,
        ...options
      }) {
        const catalogRepo = new CatalogRepoReader({
          integrations: ScmIntegrations.fromConfig(config),
          logger: options.logger,
          repo: readUbiquitiCatalogRepo(config),
        });
        const matcher = new ClientMatcher({ auth, catalog, catalogRepo });
        permissionsRegistry.addPermissions(ubiquitiPermissions);
        httpRouter.use(await createRouter({ ...options, matcher }));
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });
      },
    });
  },
});
