import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { ScmIntegrations } from '@backstage/integration';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  PEOPLE_PLUGIN_ID,
  peoplePermissions,
} from '@beverts312/backstage-plugin-contacts-common';
import {
  readTemporalConfig,
  temporalClientServiceRef,
} from '@beverts312/backstage-plugin-temporal-node';
import { CatalogRefresher } from './CatalogRefresher';
import { readPeopleRepo, readSearchConfig } from './config';
import { PeopleEditor } from './PeopleEditor';
import { ProfileSearches } from './ProfileSearches';
import { createRouter } from './router';

/**
 * Backend plugin to add, change and delete people, with commits to the repo in
 * `people.catalogRepo`, and to search for their social profiles.
 *
 * @public
 */
export const peoplePlugin = createBackendPlugin({
  pluginId: PEOPLE_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        auditor: coreServices.auditor,
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        temporal: temporalClientServiceRef,
      },
      async init(deps) {
        const { config, httpRouter, logger, permissionsRegistry } = deps;
        const editor = new PeopleEditor({
          integrations: ScmIntegrations.fromConfig(config),
          logger,
          repo: readPeopleRepo(config),
        });
        const hasTemporal = readTemporalConfig(config).connections.length > 0;
        const searches = new ProfileSearches({
          config: readSearchConfig(config),
          logger,
          temporal: hasTemporal ? deps.temporal : undefined,
        });
        permissionsRegistry.addPermissions(peoplePermissions);
        httpRouter.use(
          await createRouter({
            ...deps,
            editor,
            searches,
            refresher: new CatalogRefresher(deps),
          }),
        );
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });
      },
    });
  },
});
