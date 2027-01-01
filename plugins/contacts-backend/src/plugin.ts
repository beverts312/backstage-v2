import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { ScmIntegrations } from '@backstage/integration';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { eventsServiceRef } from '@backstage/plugin-events-node';
import {
  PEOPLE_PLUGIN_ID,
  peoplePermissions,
} from '@beverts312/backstage-plugin-contacts-common';
import { gcsServiceRef } from '@beverts312/backstage-plugin-gcs-node';
import {
  readTemporalConfig,
  temporalClientServiceRef,
} from '@beverts312/backstage-plugin-temporal-node';
import { CatalogRefresher } from './CatalogRefresher';
import {
  hasPeopleProvider,
  readPeopleBucket,
  readPeopleRepo,
  readSearchConfig,
} from './config';
import { PeopleEditor } from './PeopleEditor';
import { ProfileSearches } from './ProfileSearches';
import { createRouter } from './router';
import { BucketPeopleStore, GithubPeopleStore, PeopleStore } from './stores';

/**
 * Backend plugin to add, change and delete people, in the repo in
 * `people.catalogRepo` or the bucket in `people.catalogBucket`, and to search for their
 * social profiles.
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
        events: eventsServiceRef,
        gcs: gcsServiceRef,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        temporal: temporalClientServiceRef,
      },
      async init(deps) {
        const { config, httpRouter, logger, permissionsRegistry } = deps;
        const repo = readPeopleRepo(config);
        const bucket = readPeopleBucket(config);
        let store: PeopleStore | undefined;
        if (repo) {
          store = new GithubPeopleStore({
            integrations: ScmIntegrations.fromConfig(config),
            logger,
            refresher: new CatalogRefresher(deps),
            repo,
          });
        } else if (bucket) {
          store = new BucketPeopleStore({
            bucket: deps.gcs.bucket(bucket.name),
            events: deps.events,
            folder: bucket.path,
            logger,
          });
          if (!hasPeopleProvider(config, bucket)) {
            logger.warn(
              `No provider in catalog.providers.gcs has bucket ${bucket.name} and allows User, so the catalog won't show the people in it`,
            );
          }
        }
        const editor = new PeopleEditor({ logger, store });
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
          }),
        );
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });
      },
    });
  },
});
