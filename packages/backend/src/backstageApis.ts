import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import {
  ANNOTATION_LOCATION,
  ANNOTATION_ORIGIN_LOCATION,
  Entity,
} from '@backstage/catalog-model';
import {
  catalogProcessingExtensionPoint,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';

const PROVIDER = 'backstage-apis';

/**
 * Adds an API entity, `<plugin ID>-api`, for each plugin of this backend that serves
 * `/openapi.json`.
 */
export const catalogModuleBackstageApis = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'backstage-apis',
  register(reg) {
    reg.registerInit({
      deps: {
        auth: coreServices.auth,
        catalog: catalogProcessingExtensionPoint,
        config: coreServices.rootConfig,
        discovery: coreServices.discovery,
        scheduler: coreServices.scheduler,
        system: coreServices.rootSystemMetadata,
      },
      async init({ auth, catalog, config, discovery, scheduler, system }) {
        const servers = [{ url: config.getString('backend.baseUrl') }];

        async function toEntity(pluginId: string): Promise<Entity | undefined> {
          const { token } = await auth.getPluginRequestToken({
            onBehalfOf: await auth.getOwnServiceCredentials(),
            targetPluginId: pluginId,
          });
          const res = await fetch(
            `${await discovery.getBaseUrl(pluginId)}/openapi.json`,
            { headers: { Authorization: `Bearer ${token}` } },
          );
          // The app plugin answers everything with its page.
          const isJson = res.headers.get('content-type')?.includes('json');
          if (res.status === 404 || (res.ok && !isJson)) {
            return undefined;
          }
          if (!res.ok) {
            // Keeps all entities as they are, instead of removing this one.
            throw new Error(
              `Could not get the API of ${pluginId}: ${res.status}`,
            );
          }
          const spec = await res.json();
          const location = `${PROVIDER}:${pluginId}`;
          return {
            apiVersion: 'backstage.io/v1alpha1',
            kind: 'API',
            metadata: {
              name: `${pluginId}-api`,
              description: spec.info?.description,
              annotations: {
                [ANNOTATION_LOCATION]: location,
                [ANNOTATION_ORIGIN_LOCATION]: location,
              },
            },
            spec: {
              type: 'openapi',
              lifecycle: 'production',
              owner: 'user:bailey',
              system: 'core-infra',
              definition: JSON.stringify({ ...spec, servers }, null, 2),
            },
          };
        }

        async function refresh(connection: EntityProviderConnection) {
          const plugins = await system.getInstalledPlugins();
          const entities = await Promise.all(
            plugins.map(({ pluginId }) => toEntity(pluginId)),
          );
          await connection.applyMutation({
            type: 'full',
            entities: entities.flatMap(entity =>
              entity ? [{ entity, locationKey: PROVIDER }] : [],
            ),
          });
        }

        catalog.addEntityProvider({
          getProviderName: () => PROVIDER,
          connect: connection =>
            scheduler.scheduleTask({
              id: PROVIDER,
              frequency: { minutes: 10 },
              timeout: { minutes: 1 },
              fn: () => refresh(connection),
            }),
        });
      },
    });
  },
});
