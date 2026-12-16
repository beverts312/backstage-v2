import {
  coreServices,
  createBackendModule,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { RELATION_MEMBER_OF } from '@backstage/catalog-model';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  ListPagesResponse,
  Page,
  PageWithContent,
} from '@beverts312/backstage-plugin-pages-common';
import { mockUserToken } from '../users';
import { SeedPage, seedPages, toContent } from './pagesData';
import { json, waitFor } from './util';

/** Creates the example pages; a regular user in the SRE group, which owns `status-page`. */
const SEED_AUTHOR = 'user:default/alice';

/**
 * Adds the example pages as Alice, publishing and sharing them as their
 * data says. Does nothing if she can already see pages.
 */
export async function seedPagesWith(options: {
  baseUrl: string;
  logger: LoggerService;
  pages?: SeedPage[];
  fetchImpl?: typeof fetch;
}) {
  const { baseUrl, logger } = options;
  const doFetch = options.fetchImpl ?? fetch;
  const headers = {
    Authorization: `Bearer ${mockUserToken(SEED_AUTHOR)}`,
    'Content-Type': 'application/json',
  };
  const call = async <T>(method: string, path: string, body?: unknown) =>
    json<T>(
      await doFetch(`${baseUrl}${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );

  const existing = await call<ListPagesResponse>('GET', '/pages?limit=1');
  if (existing.items.length > 0) {
    logger.info('The pages already exist; not seeding them');
    return;
  }

  const ids = new Map<string, string>();
  const seeds = options.pages ?? seedPages;
  for (const seed of seeds) {
    const parentId = seed.parent ? ids.get(seed.parent) : undefined;
    if (seed.parent && !parentId) {
      throw new Error(`Seed page '${seed.title}' is under unknown parent`);
    }
    const { page } = await call<PageWithContent>('POST', '/pages', {
      title: seed.title,
      parentId,
      entityRef: seed.entityRef,
      ownerRef: seed.ownerRef,
      visibility: seed.visibility ?? 'public',
      content: toContent(seed.blocks),
    });
    ids.set(seed.key, page.id);
    if (seed.viewers?.length) {
      await call('PUT', `/pages/${page.id}/grants`, {
        grants: seed.viewers.map(principalRef => ({
          principalRef,
          role: 'viewer',
        })),
      });
    }
    if (seed.published) {
      await call<Page>('POST', `/pages/${page.id}/publish`, {});
    }
  }
  logger.info(`Seeded ${seeds.length} example pages`);
}

/** Seeds the pages with example data once the backend has started. */
export const pagesSeedModule = createBackendModule({
  pluginId: 'pages',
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
        lifecycle.addStartupHook(() => {
          // Alice may create pages, and attach one to `status-page`, once
          // the catalog has read her group and that component.
          waitFor('the catalog to have Alice and status-page', async () => {
            const credentials = await auth.getOwnServiceCredentials();
            const [alice, component] = await Promise.all([
              catalog.getEntityByRef(SEED_AUTHOR, { credentials }),
              catalog.getEntityByRef('component:default/status-page', {
                credentials,
              }),
            ]);
            return Boolean(
              component &&
                alice?.relations?.some(r => r.type === RELATION_MEMBER_OF),
            );
          })
            .then(async () => {
              const baseUrl = await discovery.getBaseUrl('pages');
              await waitFor('the pages backend', async () => {
                const response = await fetch(`${baseUrl}/health`);
                return response.ok;
              });
              await seedPagesWith({ baseUrl, logger });
            })
            .catch(error =>
              logger.error('Could not seed the pages', error as Error),
            );
        });
      },
    });
  },
});
