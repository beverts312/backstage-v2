import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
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
    labels: [],
    latestRevisionId: `rev-${id}`,
    publishedRevisionId: `rev-${id}`,
    publishedAt: '2026-11-02T10:00:00.000Z',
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
    listLabels: jest.fn<ReturnType<PagesApi['listLabels']>, any>(async () => ({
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
    uploadAsset: jest.fn(),
    issueAssetCookie: jest.fn<ReturnType<PagesApi['issueAssetCookie']>, any>(
      async () => ({
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      }),
    ),
  };
}

/** Renders the pages plugin in a test app at `path`. */
/** Options for {@link renderPages}. */
export interface PagesTestOptions {
  /** Names of the permissions to deny, such as `pages.page.update`. */
  deny?: string[];
  /** Called with the name of each permission the plugin asks about. */
  onAuthorize?: (permissionName: string) => void;
}

/** The catalog's users and groups in tests. */
export const CATALOG_ENTITIES = [
  {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Group',
    metadata: { name: 'sre', title: 'Site Reliability' },
    spec: { type: 'team', children: [] },
  },
  {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Group',
    metadata: { name: 'platform' },
    spec: { type: 'team', children: [] },
  },
  {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'User',
    metadata: { name: 'alice' },
    spec: { profile: { displayName: 'Alice Adams' } },
  },
];

/**
 * Renders the pages plugin in a test app at `path`, with the given pages
 * API, a catalog holding {@link CATALOG_ENTITIES}, and every permission
 * allowed except those in `deny`.
 */
export function renderPages(
  path: string,
  api: PagesApi,
  { deny = [], onAuthorize }: PagesTestOptions = {},
) {
  return renderTestApp({
    features: [pagesPlugin],
    initialRouteEntries: [path],
    // Entity links go to the catalog, which the real app installs.
    mountedRoutes: {
      '/catalog/:namespace/:kind/:name': convertLegacyRouteRef(entityRouteRef),
    },
    apis: [
      [pagesApiRef, api],
      mockApis.permission({
        authorize: request => {
          onAuthorize?.(request.permission.name);
          return deny.includes(request.permission.name)
            ? AuthorizeResult.DENY
            : AuthorizeResult.ALLOW;
        },
      }),
      catalogApiMock({ entities: CATALOG_ENTITIES }),
    ],
  });
}

/** A document using every kind of node and mark the content schema allows. */
export const RICH_CONTENT: PageContent = {
  type: 'doc',
  content: [
    {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'Getting started' }],
    },
    {
      type: 'paragraph',
      attrs: { textAlign: 'center' },
      content: [
        { type: 'text', text: 'Bold', marks: [{ type: 'bold' }] },
        { type: 'text', text: ' and ' },
        { type: 'text', text: 'italic', marks: [{ type: 'italic' }] },
        { type: 'text', text: ' with ' },
        { type: 'text', text: 'code', marks: [{ type: 'code' }] },
        { type: 'text', text: ' and a ' },
        {
          type: 'text',
          text: 'link',
          marks: [{ type: 'link', attrs: { href: 'https://example.com' } }],
        },
      ],
    },
    {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'One' }] },
          ],
        },
      ],
    },
    {
      type: 'orderedList',
      attrs: { start: 3 },
      content: [
        {
          type: 'listItem',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Three' }] },
          ],
        },
      ],
    },
    {
      type: 'taskList',
      content: [
        {
          type: 'taskItem',
          attrs: { checked: true },
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Done' }] },
          ],
        },
      ],
    },
    {
      type: 'blockquote',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Quoted' }] },
      ],
    },
    {
      type: 'codeBlock',
      attrs: { language: 'typescript' },
      content: [{ type: 'text', text: 'const answer = 42;' }],
    },
    { type: 'horizontalRule' },
    {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [
            {
              type: 'tableHeader',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'Name' }],
                },
              ],
            },
          ],
        },
        {
          type: 'tableRow',
          content: [
            {
              type: 'tableCell',
              content: [
                { type: 'paragraph', content: [{ type: 'text', text: 'API' }] },
              ],
            },
          ],
        },
      ],
    },
    {
      type: 'image',
      attrs: { src: 'https://example.com/diagram.png', alt: 'Diagram' },
    },
    {
      type: 'image',
      attrs: { assetId: '22222222-2222-4222-8222-222222222222', alt: 'Upload' },
    },
  ],
};
