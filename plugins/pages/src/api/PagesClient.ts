import {
  DiscoveryApi,
  FetchApi,
  IdentityApi,
} from '@backstage/frontend-plugin-api';
import { ResponseError } from '@backstage/errors';
import {
  CreatePageRequest,
  GetGrantsResponse,
  ListLabelsResponse,
  ListPagesQuery,
  ListPagesResponse,
  ListRevisionsResponse,
  PAGES_PLUGIN_ID,
  Page,
  PageAsset,
  PageGrant,
  PageRevision,
  PageWithContent,
  SavePageContentRequest,
  UpdatePageRequest,
} from '@beverts312/backstage-plugin-pages-common';
import { PagesApi, UploadAssetOptions } from './PagesApi';

/** Where every backend plugin issues the Backstage user cookie. */
const COOKIE_PATH = '/.backstage/auth/v1/cookie';

/** Used when the backend does not issue cookies, so none is needed. */
const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

function abortError(): Error {
  return new DOMException('The upload was cancelled', 'AbortError');
}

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
  private readonly identityApi?: Pick<IdentityApi, 'getCredentials'>;

  /**
   * @param options - `identityApi` lets uploads report progress, which
   *   `fetch` cannot; without it uploads go through `fetchApi`.
   */
  constructor(options: {
    discoveryApi: DiscoveryApi;
    fetchApi: FetchApi;
    identityApi?: Pick<IdentityApi, 'getCredentials'>;
  }) {
    this.discoveryApi = options.discoveryApi;
    this.fetchApi = options.fetchApi;
    this.identityApi = options.identityApi;
  }

  listPages(query: ListPagesQuery = {}): Promise<ListPagesResponse> {
    const { labels, ...rest } = query;
    return this.request('GET', '/pages', {
      query: {
        ...rest,
        ...(labels?.length ? { labels: labels.join(',') } : {}),
      } as Query,
    });
  }

  listLabels(): Promise<ListLabelsResponse> {
    return this.request('GET', '/labels');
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

  async uploadAsset(
    pageId: string,
    file: File,
    options: UploadAssetOptions = {},
  ): Promise<PageAsset> {
    const baseUrl = await this.discoveryApi.getBaseUrl(PAGES_PLUGIN_ID);
    const url = `${baseUrl}/pages/${enc(pageId)}/assets`;
    const body = new FormData();
    body.append('file', file, file.name);

    if (!this.identityApi) {
      const response = await this.fetchApi.fetch(url, {
        method: 'POST',
        body,
        signal: options.signal,
      });
      if (!response.ok) {
        throw await ResponseError.fromResponse(response);
      }
      options.onProgress?.(1);
      return response.json();
    }

    const { token } = await this.identityApi.getCredentials();
    const response = await new Promise<Response>((resolve, reject) => {
      const { signal, onProgress } = options;
      if (signal?.aborted) {
        reject(abortError());
        return;
      }
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }
      xhr.upload.onprogress = event => {
        if (event.lengthComputable && event.total > 0) {
          onProgress?.(event.loaded / event.total);
        }
      };
      xhr.onload = () =>
        resolve(
          new Response(xhr.responseText, {
            status: xhr.status,
            statusText: xhr.statusText,
            headers: {
              'Content-Type': xhr.getResponseHeader('Content-Type') ?? '',
            },
          }),
        );
      xhr.onerror = () => reject(new Error(`Could not upload ${file.name}`));
      xhr.onabort = () => reject(abortError());
      signal?.addEventListener('abort', () => xhr.abort(), { once: true });
      xhr.send(body);
    });
    if (!response.ok) {
      throw await ResponseError.fromResponse(response);
    }
    options.onProgress?.(1);
    return response.json();
  }

  async issueAssetCookie(): Promise<{ expiresAt: string }> {
    const baseUrl = await this.discoveryApi.getBaseUrl(PAGES_PLUGIN_ID);
    const response = await this.fetchApi.fetch(`${baseUrl}${COOKIE_PATH}`, {
      credentials: 'include',
    });
    if (response.status === 404) {
      return { expiresAt: new Date(Date.now() + ONE_YEAR_MS).toISOString() };
    }
    if (!response.ok) {
      throw await ResponseError.fromResponse(response);
    }
    return response.json();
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
