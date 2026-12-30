import {
  coreServices,
  createBackendModule,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { RELATION_MEMBER_OF } from '@backstage/catalog-model';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  DefaultApiClient,
  StoredLayout,
} from '@beverts312/backstage-plugin-places-common';
import { mockUserToken } from '../users';
import { EXAMPLE_LAYOUTS } from './placesData';
import { json, waitFor } from './util';

/** A places admin in examples/org.yaml. */
const SEED_ADMIN = 'user:default/admin';

/** Saves the example layouts, unless there are some already. */
export async function seedPlaces(options: {
  client: DefaultApiClient;
  logger: LoggerService;
}) {
  const { client, logger } = options;
  const admin = { token: mockUserToken(SEED_ADMIN) };
  const layouts = Object.entries(EXAMPLE_LAYOUTS).map(
    ([name, layout]): StoredLayout => ({
      placeRef: `place:default/${name}`,
      version: 0,
      layout: layout as StoredLayout['layout'],
    }),
  );
  const placeRefs = layouts.map(({ placeRef }) => placeRef);
  const stored = await json(
    await client.getLayouts({ body: { placeRefs } }, admin),
  );
  if (stored.layouts.length > 0) {
    logger.info('There are layouts of places already; not seeding them');
    return;
  }
  await json(await client.saveLayouts({ body: { layouts } }, admin));
  logger.info(`Seeded the layouts of ${layouts.length} places`);
}

/** Seeds the places plugin with example layouts once the backend has started. */
export const placesSeedModule = createBackendModule({
  pluginId: 'places',
  moduleId: 'dev-seed',
  register(reg) {
    reg.registerInit({
      deps: {
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        discovery: coreServices.discovery,
        lifecycle: coreServices.rootLifecycle,
        logger: coreServices.logger,
      },
      async init({ auth, catalog, discovery, lifecycle, logger }) {
        const client = new DefaultApiClient({
          discoveryApi: discovery,
          fetchApi: { fetch },
        });
        const placeRefs = Object.keys(EXAMPLE_LAYOUTS).map(
          name => `place:default/${name}`,
        );
        lifecycle.addStartupHook(() => {
          // Layouts can only be saved for places that the catalog has, by an
          // admin whose group it has read.
          waitFor('the example places and the admin', async () => {
            const { items } = await catalog.getEntitiesByRefs(
              { entityRefs: [SEED_ADMIN, ...placeRefs] },
              { credentials: await auth.getOwnServiceCredentials() },
            );
            return (
              items.every(Boolean) &&
              items[0]?.relations?.some(r => r.type === RELATION_MEMBER_OF)
            );
          })
            .then(() =>
              waitFor('the places plugin', async () => {
                const response = await client.getHealth({});
                return response.ok;
              }),
            )
            .then(() => seedPlaces({ client, logger }))
            .catch(error =>
              logger.error('Could not seed the layouts of places', error),
            );
        });
      },
    });
  },
});
