import {
  coreServices,
  createBackendModule,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { RELATION_MEMBER_OF } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  DefaultApiClient,
  GlossaryTerm,
  TermInput,
} from '@beverts312/backstage-plugin-glossary-common';
import { mockUserToken } from '../users';
import {
  SeedChangeRequest,
  SeedTerm,
  seedChangeRequests,
  seedTerms,
} from './glossaryData';

/** Creates the example terms; a glossary admin in examples/org.yaml. */
const SEED_ADMIN = 'user:default/admin';
/** Proposes the example change requests; a regular user. */
const SEED_PROPOSER = 'user:default/bob';

async function json<T>(response: {
  ok: boolean;
  json(): Promise<T>;
}): Promise<T> {
  if (!response.ok) {
    throw await ResponseError.fromResponse(response as Response);
  }
  return response.json();
}

export function toInput(term: SeedTerm, ids: Map<string, string>): TermInput {
  return {
    name: term.name,
    definition: term.definition,
    aliases: [
      ...(term.acronyms ?? []).map(alias => ({
        alias,
        kind: 'acronym' as const,
      })),
      ...(term.synonyms ?? []).map(alias => ({
        alias,
        kind: 'synonym' as const,
      })),
    ],
    relatedTermIds: (term.related ?? []).map(name => {
      const id = ids.get(name);
      if (!id) {
        throw new Error(
          `Seed term '${term.name}' relates to unknown '${name}'`,
        );
      }
      return id;
    }),
    ownerRef: term.ownerRef,
  };
}

function toSeedTerm(term: GlossaryTerm, names: Map<string, string>): SeedTerm {
  return {
    name: term.name,
    definition: term.definition,
    acronyms: term.aliases.filter(a => a.kind === 'acronym').map(a => a.alias),
    synonyms: term.aliases.filter(a => a.kind !== 'acronym').map(a => a.alias),
    related: term.relatedTerms.map(r => names.get(r.id) ?? r.id),
    ownerRef: term.ownerRef,
  };
}

/**
 * Adds the example terms as the admin, then opens the example change
 * requests as Bob. Does nothing if the glossary already has terms.
 */
export async function seedGlossary(options: {
  client: DefaultApiClient;
  logger: LoggerService;
  terms?: SeedTerm[];
  changeRequests?: SeedChangeRequest[];
}) {
  const { client, logger } = options;
  const admin = { token: mockUserToken(SEED_ADMIN) };
  const bob = { token: mockUserToken(SEED_PROPOSER) };

  const existing = await json(
    await client.listTerms({ query: { limit: 1 } }, admin),
  );
  if (existing.totalCount > 0) {
    logger.info('The glossary already has terms; not seeding it');
    return;
  }

  const terms = new Map<string, GlossaryTerm>();
  const ids = new Map<string, string>();
  for (const seed of options.terms ?? seedTerms) {
    const term = await json(
      await client.createTerm({ body: toInput(seed, ids) }, admin),
    );
    terms.set(term.name, term);
    ids.set(term.name, term.id);
  }
  const names = new Map([...ids].map(([name, id]) => [id, name]));

  for (const request of options.changeRequests ?? seedChangeRequests) {
    if (request.action === 'create') {
      await json(
        await client.createChangeRequest(
          {
            body: {
              action: 'create',
              comment: request.comment,
              proposed: toInput(request.proposed, ids),
            },
          },
          bob,
        ),
      );
      continue;
    }
    const term = terms.get(request.term);
    if (!term) {
      throw new Error(`Seed change request names unknown '${request.term}'`);
    }
    await json(
      await client.createChangeRequest(
        {
          body: {
            action: request.action,
            termId: term.id,
            baseRevisionId: term.currentRevisionId,
            comment: request.comment,
            ...(request.action === 'update' && {
              proposed: toInput(
                { ...toSeedTerm(term, names), ...request.proposed },
                ids,
              ),
            }),
          },
        },
        bob,
      ),
    );
  }

  logger.info(
    `Seeded the glossary with ${terms.size} terms and ${
      (options.changeRequests ?? seedChangeRequests).length
    } open change requests`,
  );
}

/** Retries `ready` every half second for up to a minute. */
async function waitFor(what: string, ready: () => Promise<boolean>) {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      if (await ready()) {
        return;
      }
    } catch {
      // Not listening yet.
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

/** Seeds the glossary with example data once the backend has started. */
export const glossarySeedModule = createBackendModule({
  pluginId: 'glossary',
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
          // The admin may create terms once the catalog has read their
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
              waitFor('the glossary', async () => {
                const response = await client.getHealth({});
                return response.ok;
              }),
            )
            .then(() => seedGlossary({ client, logger }))
            .catch(error =>
              logger.error('Could not seed the glossary', error as Error),
            );
        });
      },
    });
  },
});
