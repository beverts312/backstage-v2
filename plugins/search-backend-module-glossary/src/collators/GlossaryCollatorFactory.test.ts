import { mockServices } from '@backstage/backend-test-utils';
import {
  LunrSearchEngine,
  TestPipeline,
} from '@backstage/plugin-search-backend-node';
import {
  GlossaryTerm,
  glossaryTermReadPermission,
} from '@beverts312/backstage-plugin-glossary-common';
import { GlossaryCollatorFactory } from './GlossaryCollatorFactory';

function makeTerm(overrides: Partial<GlossaryTerm> = {}): GlossaryTerm {
  const slug = overrides.slug ?? 'service-level-objective';
  return {
    id: `id-${slug}`,
    slug,
    name: 'Service Level Objective',
    definition:
      'A **target** value for a [service level indicator](/glossary/sli).\n\nMeasured over a window.',
    aliases: [
      { alias: 'SLO', kind: 'acronym' },
      { alias: 'Reliability target', kind: 'synonym' },
    ],
    relatedTerms: [],
    ownerRef: 'group:default/sre',
    currentRevisionId: `rev-${slug}`,
    createdBy: 'user:default/alice',
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-02T10:00:00.000Z',
    ...overrides,
  };
}

const BASE_URL = 'http://glossary.test/api/glossary';

/**
 * A fake glossary API: serves `terms` from `GET /terms` with paging, or
 * fails with `failWith`.
 */
function fakeGlossary(terms: GlossaryTerm[], failWith?: number) {
  return jest.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = new URL(String(input));
    if (failWith) {
      return new Response(
        JSON.stringify({
          error: { name: 'Error', message: 'Service unavailable' },
          response: { statusCode: failWith },
        }),
        { status: failWith, headers: { 'Content-Type': 'application/json' } },
      );
    }
    const limit = Number(url.searchParams.get('limit'));
    const offset = Number(url.searchParams.get('offset') ?? 0);
    return new Response(
      JSON.stringify({
        items: terms.slice(offset, offset + limit),
        totalCount: terms.length,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  });
}

function makeFactory(fetchImpl: typeof fetch) {
  return new GlossaryCollatorFactory({
    auth: mockServices.auth(),
    discovery: {
      getBaseUrl: async () => BASE_URL,
      getExternalBaseUrl: async () => BASE_URL,
    },
    fetch: fetchImpl,
  });
}

async function collect(factory: GlossaryCollatorFactory) {
  const documents = [];
  for await (const document of await factory.getCollator()) {
    documents.push(document);
  }
  return documents;
}

describe('GlossaryCollatorFactory', () => {
  it('indexes terms as glossary-term documents, checked with the read permission', () => {
    const factory = makeFactory(fakeGlossary([]));
    expect(factory.type).toBe('glossary-term');
    // The search backend only shows a user the documents whose resourceRef
    // this permission allows, so terms a user may not read stay hidden.
    expect(factory.visibilityPermission).toBe(glossaryTermReadPermission);
  });

  it('turns each term into a document', async () => {
    const fetchImpl = fakeGlossary([makeTerm()]);

    const [document] = await collect(makeFactory(fetchImpl));

    expect(document).toEqual({
      title: 'Service Level Objective (SLO)',
      text: 'SLO\nReliability target\nA target value for a service level indicator. Measured over a window.',
      location: '/glossary/service-level-objective',
      authorization: { resourceRef: 'id-service-level-objective' },
      name: 'Service Level Objective',
      slug: 'service-level-objective',
      acronyms: ['SLO'],
      synonyms: ['Reliability target'],
      summary: 'A target value for a service level indicator.',
      ownerRef: 'group:default/sre',
    });
  });

  it('reads the terms with a service token for the glossary backend', async () => {
    const fetchImpl = fakeGlossary([makeTerm()]);

    await collect(makeFactory(fetchImpl));

    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`${BASE_URL}/terms?limit=500&offset=0`);
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toMatch(
      /^Bearer mock-service-token:.*"target":"glossary"/,
    );
  });

  it('pages through every term', async () => {
    const terms = Array.from({ length: 1201 }, (_, i) =>
      makeTerm({ slug: `term-${i}`, name: `Term ${i}`, aliases: [] }),
    );
    const fetchImpl = fakeGlossary(terms);

    const documents = await collect(makeFactory(fetchImpl));

    expect(documents).toHaveLength(1201);
    expect(
      fetchImpl.mock.calls.map(([url]) =>
        new URL(String(url)).searchParams.get('offset'),
      ),
    ).toEqual(['0', '500', '1000']);
    expect(new Set(documents.map(d => d.location)).size).toBe(1201);
  });

  it('fails the run when the glossary cannot be read', async () => {
    await expect(
      collect(makeFactory(fakeGlossary([makeTerm()], 503))),
    ).rejects.toThrow(/Request failed with 503/);
  });

  it('makes terms findable by acronym, other name and definition', async () => {
    const engine = new LunrSearchEngine({
      logger: mockServices.logger.mock(),
    });
    const factory = makeFactory(
      fakeGlossary([
        makeTerm(),
        // Mentions the acronym, but should rank below the term it names.
        makeTerm({
          slug: 'error-budget',
          name: 'Error Budget',
          definition: 'How much *unreliability* an SLO allows.',
          aliases: [],
        }),
      ]),
    );

    const { error } = await TestPipeline.fromCollator(
      await factory.getCollator(),
    )
      .withIndexer(await engine.getIndexer(factory.type))
      .execute();
    expect(error).toBeUndefined();

    // Lunr also returns fuzzy matches, so check the best one.
    const topResult = async (term: string) =>
      (await engine.query({ term, types: ['glossary-term'] })).results[0]
        ?.document.title;
    expect(await topResult('SLO')).toBe('Service Level Objective (SLO)');
    expect(await topResult('reliability target')).toBe(
      'Service Level Objective (SLO)',
    );
    expect(await topResult('unreliability')).toBe('Error Budget');
  });
});
