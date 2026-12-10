import { renderTestApp } from '@backstage/frontend-test-utils';
import { convertLegacyRouteRef } from '@backstage/core-compat-api';
import { ResponseError } from '@backstage/errors';
import { entityRouteRef } from '@backstage/plugin-catalog-react';
import {
  Page,
  PageContent,
  PageWithContent,
} from '@beverts312/backstage-plugin-pages-common';
import { PagesApi, pagesApiRef } from '../api';
import { pagesPlugin } from '../plugin';

/** A page with defaults for every field. */
export function makePage(overrides: Partial<Page> = {}): Page {
  const id = overrides.id ?? '11111111-1111-4111-8111-111111111111';
  return {
    id,
    slug: 'runbook',
    title: 'Runbook',
    parentId: null,
    entityRef: null,
    ownerRef: 'group:default/sre',
    visibility: 'public',
    status: 'published',
    latestRevisionId: `rev-${id}`,
    publishedRevisionId: `rev-${id}`,
    createdBy: 'user:default/alice',
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-02T10:00:00.000Z',
    ...overrides,
  };
}

/** A paragraph document. */
export function doc(...paragraphs: string[]): PageContent {
  return {
    type: 'doc',
    content: paragraphs.map(text => ({
      type: 'paragraph',
      content: [{ type: 'text', text }],
    })),
  };
}

/** A page as `getPage` returns it, with the given content. */
export function makePageWithContent(
  overrides: Partial<Page> = {},
  content: PageContent = doc('Step one'),
  isDraft = false,
): PageWithContent {
  const page = makePage(overrides);
  return {
    page,
    revision: {
      id: page.latestRevisionId,
      pageId: page.id,
      title: page.title,
      authorRef: page.createdBy,
      message: null,
      createdAt: page.updatedAt,
      content,
    },
    isDraft,
  };
}

/** An error response from the pages backend. */
export async function responseError(
  statusCode: number,
  name: string,
  message: string,
): Promise<ResponseError> {
  return ResponseError.fromResponse(
    new Response(
      JSON.stringify({
        error: { name, message },
        request: { method: 'GET', url: '/pages' },
        response: { statusCode },
      }),
      { status: statusCode, headers: { 'Content-Type': 'application/json' } },
    ),
  );
}

/** A mocked pages API; every method is a jest mock. */
export function mockPagesApi(): jest.Mocked<PagesApi> {
  return {
    listPages: jest.fn<ReturnType<PagesApi['listPages']>, any>(async () => ({
      items: [],
    })),
    getPage: jest.fn(),
    createPage: jest.fn(),
    updatePage: jest.fn(),
    deletePage: jest.fn(),
    savePageContent: jest.fn(),
    publishPage: jest.fn(),
    unpublishPage: jest.fn(),
    listRevisions: jest.fn(),
    getRevision: jest.fn(),
    restoreRevision: jest.fn(),
    getGrants: jest.fn(),
    putGrants: jest.fn(),
    getAssetUrl: jest.fn<ReturnType<PagesApi['getAssetUrl']>, any>(
      async id => `http://localhost:7007/api/pages/assets/${id}`,
    ),
  };
}

/** Renders the pages plugin in a test app at `path`. */
export function renderPages(path: string, api: PagesApi) {
  return renderTestApp({
    features: [pagesPlugin],
    initialRouteEntries: [path],
    // Entity links go to the catalog, which the real app installs.
    mountedRoutes: {
      '/catalog/:namespace/:kind/:name': convertLegacyRouteRef(entityRouteRef),
    },
    apis: [[pagesApiRef, api]],
  });
}
