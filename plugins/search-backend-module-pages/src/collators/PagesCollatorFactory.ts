import { AuthService, DiscoveryService } from '@backstage/backend-plugin-api';
import { ResponseError } from '@backstage/errors';
import {
  DocumentCollatorFactory,
  IndexableDocument,
} from '@backstage/plugin-search-common';
import {
  ListPagesResponse,
  PAGES_PAGE_RESOURCE_TYPE,
  PAGES_PLUGIN_ID,
  Page,
  PageWithContent,
  contentToText,
  pagesPageReadPermission,
} from '@beverts312/backstage-plugin-pages-common';
import { Readable } from 'node:stream';

/** The search document type of pages. */
export const PAGES_SEARCH_TYPE = PAGES_PAGE_RESOURCE_TYPE;

/**
 * A published page in the search index.
 *
 * @public
 */
export interface PageDocument extends IndexableDocument {
  /** The page's id, as in `/pages/:pageId`. */
  pageId: string;
  /** The user or group that owns the page. */
  ownerRef: string;
  /** The catalog entity the page is attached to, if any. */
  entityRef?: string;
  /** When the page was last changed. */
  updatedAt: string;
}

/** How many pages to list per request; the API's maximum. */
const PAGE_SIZE = 100;

/** Turns a published page and its text into its search document. */
export function toDocument(page: Page, text: string): PageDocument {
  return {
    title: page.title,
    text,
    location: `/pages/${encodeURIComponent(page.id)}`,
    authorization: { resourceRef: page.id },
    pageId: page.id,
    ownerRef: page.ownerRef,
    ...(page.entityRef ? { entityRef: page.entityRef } : {}),
    updatedAt: page.updatedAt,
  };
}

/**
 * Collates published pages for the search index. Pages are read with the
 * search backend's own credentials, which may read pages but not edit them,
 * so the pages API returns each page's published revision, never a draft.
 * Each document carries the page's id, so the search backend only shows a
 * user the pages they may read.
 *
 * @public
 */
export class PagesCollatorFactory implements DocumentCollatorFactory {
  readonly type = PAGES_SEARCH_TYPE;
  readonly visibilityPermission = pagesPageReadPermission;

  private readonly auth: AuthService;
  private readonly discovery: DiscoveryService;
  private readonly fetch: typeof fetch;

  constructor(options: {
    auth: AuthService;
    discovery: DiscoveryService;
    fetch?: typeof fetch;
  }) {
    this.auth = options.auth;
    this.discovery = options.discovery;
    this.fetch = options.fetch ?? fetch;
  }

  async getCollator(): Promise<Readable> {
    return Readable.from(this.execute());
  }

  private async *execute(): AsyncGenerator<PageDocument> {
    const { token } = await this.auth.getPluginRequestToken({
      onBehalfOf: await this.auth.getOwnServiceCredentials(),
      targetPluginId: PAGES_PLUGIN_ID,
    });
    const baseUrl = await this.discovery.getBaseUrl(PAGES_PLUGIN_ID);

    const get = async <T>(path: string): Promise<T> => {
      const response = await this.fetch(`${baseUrl}${path}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        throw await ResponseError.fromResponse(response);
      }
      return (await response.json()) as T;
    };

    let cursor: string | undefined;
    do {
      const query = new URLSearchParams({
        status: 'published',
        limit: String(PAGE_SIZE),
      });
      if (cursor) {
        query.set('cursor', cursor);
      }
      const list = await get<ListPagesResponse>(`/pages?${query}`);
      for (const page of list.items) {
        const { revision } = await get<PageWithContent>(
          `/pages/${encodeURIComponent(page.id)}`,
        );
        yield toDocument(page, contentToText(revision.content));
      }
      cursor = list.nextCursor;
    } while (cursor);
  }
}
