import {
  coreServices,
  createBackendModule,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { RELATION_MEMBER_OF } from '@backstage/catalog-model';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  DefaultApiClient,
  ListOccurrences,
} from '@beverts312/backstage-plugin-calendar-common';
import { mockUserToken } from '../users';
import { SeedEvent, seedEvents } from './calendarData';
import { json, waitFor } from './util';

/** Creates the example events; a calendar admin in examples/org.yaml. */
const SEED_ADMIN = 'user:default/admin';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Adds the example events as the admin, then cancels or changes the
 * occurrences they list. Does nothing if the calendar already has events
 * around now.
 */
export async function seedCalendar(options: {
  client: DefaultApiClient;
  logger: LoggerService;
  events?: SeedEvent[];
}) {
  const { client, logger } = options;
  const admin = { token: mockUserToken(SEED_ADMIN) };

  const now = Date.now();
  const from = new Date(now - 180 * DAY_MS).toISOString();
  // The generated type renames `from` to `_from`, but the URL template still
  // reads `from`, so both are passed (as the frontend's client does).
  const query = {
    _from: from,
    from,
    to: new Date(now + 180 * DAY_MS).toISOString(),
  } as ListOccurrences['query'];
  const existing = await json(await client.listOccurrences({ query }, admin));
  if (existing.items.length > 0) {
    logger.info('The calendar already has events; not seeding it');
    return;
  }

  const events = options.events ?? seedEvents();
  for (const { exceptions, ...input } of events) {
    const event = await json(await client.createEvent({ body: input }, admin));
    for (const exception of exceptions ?? []) {
      await json(
        await client.updateOccurrence(
          { path: { eventId: event.id }, body: exception },
          admin,
        ),
      );
    }
  }

  logger.info(`Seeded the calendar with ${events.length} events`);
}

/** Seeds the calendar with example events once the backend has started. */
export const calendarSeedModule = createBackendModule({
  pluginId: 'calendar',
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
        lifecycle.addStartupHook(() => {
          // The admin may create events once the catalog has read their
          // group, a few seconds after startup.
          waitFor('the admin to be in the catalog', async () => {
            const admin = await catalog.getEntityByRef(SEED_ADMIN, {
              credentials: await auth.getOwnServiceCredentials(),
            });
            return Boolean(
              admin?.relations?.some(r => r.type === RELATION_MEMBER_OF),
            );
          })
            .then(() =>
              waitFor('the calendar', async () => {
                const response = await client.getHealth({});
                return response.ok;
              }),
            )
            .then(() => seedCalendar({ client, logger }))
            .catch(error =>
              logger.error('Could not seed the calendar', error as Error),
            );
        });
      },
    });
  },
});
