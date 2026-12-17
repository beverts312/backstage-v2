import { mockServices } from '@backstage/backend-test-utils';
import {
  LunrSearchEngine,
  TestPipeline,
} from '@backstage/plugin-search-backend-node';
import {
  Page,
  PageContent,
  PageWithContent,
  pagesPageReadPermission,
} from '@beverts312/backstage-plugin-pages-common';
import { PagesCollatorFactory } from './PagesCollatorFactory';

const BASE_URL = 'http://localhost:7007/api/pages';

function doc(...paragraphs: string[]): PageContent {
  return {
    type: 'doc',
    content: paragraphs.map(text => ({
      type: 'paragraph',
      content: [{ type: 'text', text }],
    })),
  };
}

type Fixture = { page: Page; published: PageContent; draft?: PageContent };

function makeFixture(
  n: number,
  overrides: Partial<Page> = {},
  content: Partial<Fixture> = {},
): Fixture {
  const id = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  return {
    page: {
      id,
      slug: `page-${n}`,
      title: `Page ${n}`,
      parentId: null,
      entityRef: null,
      ownerRef: 'group:default/platform',
      visibility: 'public',
      status: 'published',
      labels: [],
      latestRevisionId: `00000000-0000-4000-9000-${String(n).padStart(
        12,
        '0',
      )}`,
      publishedRevisionId: `00000000-0000-4000-a000-${String(n).padStart(
        12,
        '0',
      )}`,
      publishedAt: '2026-11-02T10:00:00.000Z',
      createdBy: 'user:default/alice',
      createdAt: '2026-11-01T10:00:00.000Z',
      updatedAt: '2026-11-02T10:00:00.000Z',
      ...overrides,
    },
    published: doc(`Body of page ${n}`),
    ...content,
  };
}

/**
 * A fake pages API. Like the real one for a service caller, `GET
 * /pages/:id` returns the published revision, even when a newer draft exists.
 */
function fakePages(fixtures: Fixture[], failWith?: number) {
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
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

    if (url.pathname.endsWith('/pages')) {
      const status = url.searchParams.get('status');
      const limit = Number(url.searchParams.get('limit'));
      const offset = Number(url.searchParams.get('cursor') ?? 0);
      const matching = fixtures.filter(
        f => !status || f.page.status === status,
      );
      const items = matching.slice(offset, offset + limit).map(f => f.page);
      return json({
        items,
        ...(offset + limit < matching.length
          ? { nextCursor: String(offset + limit) }
          : {}),
      });
    }
    const id = url.pathname.split('/').pop();
    const fixture = fixtures.find(f => f.page.id === id);
    if (!fixture) {
      return new Response('{}', { status: 404 });
    }
    const body: PageWithContent = {
      page: fixture.page,
      revision: {
        id: fixture.page.publishedRevisionId!,
        pageId: fixture.page.id,
        title: fixture.page.title,
        authorRef: 'user:default/alice',
        message: null,
        createdAt: '2026-11-02T10:00:00.000Z',
        content: fixture.published,
      },
      isDraft: false,
    };
    return json(body);
  });
}

function makeFactory(fetchImpl: typeof fetch) {
  return new PagesCollatorFactory({
    auth: mockServices.auth(),
    discovery: {
      getBaseUrl: async () => BASE_URL,
      getExternalBaseUrl: async () => BASE_URL,
    },
    fetch: fetchImpl,
  });
}

async function collect(factory: PagesCollatorFactory) {
  const documents = [];
  for await (const document of await factory.getCollator()) {
    documents.push(document);
  }
  return documents;
}

describe('PagesCollatorFactory', () => {
  it('indexes pages as pages-page documents, checked with the read permission', () => {
    const factory = makeFactory(fakePages([]));
    expect(factory.type).toBe('pages-page');
    // The search backend only shows a user the documents whose resourceRef
    // this permission allows, so pages a user may not read stay hidden.
    expect(factory.visibilityPermission).toBe(pagesPageReadPermission);
  });

  it('turns each published page into a document', async () => {
    const fixture = makeFixture(
      1,
      { title: 'Onboarding', entityRef: 'component:default/api' },
      { published: doc('Welcome aboard.', 'Read the handbook.') },
    );

    const [document] = await collect(makeFactory(fakePages([fixture])));

    expect(document).toEqual({
      title: 'Onboarding',
      text: 'Welcome aboard.\nRead the handbook.',
      location: `/pages/${fixture.page.id}`,
      authorization: { resourceRef: fixture.page.id },
      pageId: fixture.page.id,
      ownerRef: 'group:default/platform',
      entityRef: 'component:default/api',
      updatedAt: '2026-11-02T10:00:00.000Z',
    });
  });

  it('leaves entityRef out for pages without an entity', async () => {
    const [document] = await collect(makeFactory(fakePages([makeFixture(1)])));
    expect(document).not.toHaveProperty('entityRef');
  });

  it('skips drafts and indexes the published text, not a newer draft', async () => {
    const fixtures = [
      makeFixture(1, {}, { published: doc('published words') }),
      makeFixture(2, { status: 'draft', publishedRevisionId: null }),
    ];

    const documents = await collect(makeFactory(fakePages(fixtures)));

    expect(documents.map(d => d.pageId)).toEqual([fixtures[0].page.id]);
    expect(documents[0].text).toBe('published words');
  });

  it('reads pages with a service token for the pages backend', async () => {
    const fetchImpl = fakePages([makeFixture(1)]);

    await collect(makeFactory(fetchImpl));

    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`${BASE_URL}/pages?status=published&limit=100`);
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toMatch(
      /^Bearer mock-service-token:.*"target":"pages"/,
    );
  });

  it('pages through every page', async () => {
    const fixtures = Array.from({ length: 250 }, (_, i) => makeFixture(i + 1));
    const fetchImpl = fakePages(fixtures);

    const documents = await collect(makeFactory(fetchImpl));

    expect(documents).toHaveLength(250);
    expect(new Set(documents.map(d => d.location)).size).toBe(250);
    const listCalls = fetchImpl.mock.calls
      .map(([url]) => new URL(String(url)))
      .filter(url => url.pathname.endsWith('/pages'));
    expect(listCalls.map(url => url.searchParams.get('cursor'))).toEqual([
      null,
      '100',
      '200',
    ]);
  });

  it('fails the run when the pages cannot be read', async () => {
    await expect(
      collect(makeFactory(fakePages([makeFixture(1)], 503))),
    ).rejects.toThrow(/Request failed with 503/);
  });

  it('makes pages findable by title and body', async () => {
    const engine = new LunrSearchEngine({
      logger: mockServices.logger.mock(),
    });
    const factory = makeFactory(
      fakePages([
        makeFixture(
          1,
          { title: 'Onboarding' },
          { published: doc('Request laptop access on day one.') },
        ),
        makeFixture(
          2,
          { title: 'Runbook' },
          { published: doc('Restart the unreliable ingestion worker.') },
        ),
      ]),
    );

    const { error } = await TestPipeline.fromCollator(
      await factory.getCollator(),
    )
      .withIndexer(await engine.getIndexer(factory.type))
      .execute();
    expect(error).toBeUndefined();

    const topResult = async (term: string) =>
      (await engine.query({ term, types: ['pages-page'] })).results[0]?.document
        .title;
    expect(await topResult('onboarding')).toBe('Onboarding');
    expect(await topResult('ingestion')).toBe('Runbook');
  });
});
