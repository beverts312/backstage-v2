import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import { ResponseError } from '@backstage/errors';
import {
  CreatePageRequest,
  GetGrantsResponse,
  ListPagesQuery,
  ListPagesResponse,
  ListRevisionsResponse,
  PAGES_PLUGIN_ID,
  Page,
  PageGrant,
  PageRevision,
  PageWithContent,
  SavePageContentRequest,
  UpdatePageRequest,
} from '@beverts312/backstage-plugin-pages-common';
import { PagesApi } from './PagesApi';

type Query = Record<string, string | number | undefined>;

const enc = encodeURIComponent;

/**
 * The default {@link PagesApi}, calling the pages backend over HTTP.
 *
 * @public
 */
export class PagesClient implements PagesApi {
  private readonly discoveryApi: DiscoveryApi;
  private readonly fetchApi: FetchApi;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.discoveryApi = options.discoveryApi;
    this.fetchApi = options.fetchApi;
  }

  listPages(query: ListPagesQuery = {}): Promise<ListPagesResponse> {
    return this.request('GET', '/pages', { query: query as Query });
  }

  getPage(pageId: string): Promise<PageWithContent> {
    return this.request('GET', `/pages/${enc(pageId)}`);
  }

  createPage(request: CreatePageRequest): Promise<PageWithContent> {
    return this.request('POST', '/pages', { body: request });
  }

  updatePage(pageId: string, request: UpdatePageRequest): Promise<Page> {
    return this.request('PATCH', `/pages/${enc(pageId)}`, { body: request });
  }

  async deletePage(pageId: string): Promise<void> {
    await this.request('DELETE', `/pages/${enc(pageId)}`);
  }

  savePageContent(
    pageId: string,
    request: SavePageContentRequest,
  ): Promise<PageWithContent> {
    return this.request('PUT', `/pages/${enc(pageId)}/content`, {
      body: request,
    });
  }

  publishPage(pageId: string, revisionId?: string): Promise<Page> {
    return this.request('POST', `/pages/${enc(pageId)}/publish`, {
      body: revisionId ? { revisionId } : {},
    });
  }

  unpublishPage(pageId: string): Promise<Page> {
    return this.request('POST', `/pages/${enc(pageId)}/unpublish`);
  }

  listRevisions(
    pageId: string,
    page: { limit?: number; offset?: number } = {},
  ): Promise<ListRevisionsResponse> {
    return this.request('GET', `/pages/${enc(pageId)}/revisions`, {
      query: page,
    });
  }

  getRevision(pageId: string, revisionId: string): Promise<PageRevision> {
    return this.request(
      'GET',
      `/pages/${enc(pageId)}/revisions/${enc(revisionId)}`,
    );
  }

  restoreRevision(
    pageId: string,
    revisionId: string,
    message?: string,
  ): Promise<PageWithContent> {
    return this.request(
      'POST',
      `/pages/${enc(pageId)}/revisions/${enc(revisionId)}/restore`,
      { body: message ? { message } : {} },
    );
  }

  getGrants(pageId: string): Promise<GetGrantsResponse> {
    return this.request('GET', `/pages/${enc(pageId)}/grants`);
  }

  putGrants(pageId: string, grants: PageGrant[]): Promise<GetGrantsResponse> {
    return this.request('PUT', `/pages/${enc(pageId)}/grants`, {
      body: { grants },
    });
  }

  async getAssetUrl(assetId: string): Promise<string> {
    const baseUrl = await this.discoveryApi.getBaseUrl(PAGES_PLUGIN_ID);
    return `${baseUrl}/assets/${enc(assetId)}`;
  }

  private async request<T>(
    method: string,
    path: string,
    options: { query?: Query; body?: unknown } = {},
  ): Promise<T> {
    const baseUrl = await this.discoveryApi.getBaseUrl(PAGES_PLUGIN_ID);
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) {
        params.set(key, String(value));
      }
    }
    const search = params.size > 0 ? `?${params}` : '';
    const response = await this.fetchApi.fetch(`${baseUrl}${path}${search}`, {
      method,
      ...(options.body === undefined
        ? {}
        : {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(options.body),
          }),
    });
    if (!response.ok) {
      throw await ResponseError.fromResponse(response);
    }
    return (response.status === 204 ? undefined : await response.json()) as T;
  }
}
