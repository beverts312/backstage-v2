/** The base of the Cloud Asset API. */
export const CLOUD_ASSET_API = 'https://cloudasset.googleapis.com/v1';
/** The base of the Resource Manager API. */
export const RESOURCE_MANAGER_API =
  'https://cloudresourcemanager.googleapis.com/v3';

const MAX_ATTEMPTS = 5;
const PAGE_SIZE = '1000';

/**
 * Gets the headers that sign a request. `GoogleAuth` from
 * `google-auth-library` is one.
 *
 * @public
 */
export interface GoogleAuthHeaders {
  getRequestHeaders(url?: string): Promise<Record<string, string>>;
}

/** An asset from Cloud Asset Inventory, with `contentType=RESOURCE`. */
export interface Asset {
  /** The full resource name, `//<service>/<path>`. */
  name: string;
  assetType: string;
  resource?: {
    /** The full resource name of the parent. */
    parent?: string;
    location?: string;
    /** The resource, as its own API returns it. */
    data?: Record<string, any>;
  };
}

/**
 * Google answered with an error.
 *
 * @public
 */
export class GoogleApiError extends Error {
  constructor(readonly path: string, readonly status: number, message: string) {
    super(`Google ${path} failed with ${status}: ${message}`);
    this.name = 'GoogleApiError';
  }
}

/** Options for {@link GoogleClient}. */
export interface GoogleClientOptions {
  auth: GoogleAuthHeaders;
  fetch?: typeof fetch;
  /** Waits between retries. Replaced in tests. */
  sleep?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
}

const defaultSleep = (ms: number) =>
  new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * A read-only client for the two list endpoints the provider needs. It
 * follows page tokens and retries rate limits and server errors.
 */
export class GoogleClient {
  private readonly fetchFn: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly options: GoogleClientOptions) {
    this.fetchFn = options.fetch ?? fetch;
    this.sleep = options.sleep ?? defaultSleep;
  }

  /** The organizations the credentials can see, as `organizations/<number>`. */
  async organizations(): Promise<{ name: string; displayName?: string }[]> {
    const found: { name: string; displayName?: string }[] = [];
    const url = new URL(`${RESOURCE_MANAGER_API}/organizations:search`);
    for await (const page of this.pages(url)) {
      found.push(...(page.organizations ?? []));
    }
    return found;
  }

  /** Every asset of the given types under an organization, folder or project. */
  async *assets(parent: string, assetTypes: string[]): AsyncGenerator<Asset> {
    const url = new URL(`${CLOUD_ASSET_API}/${parent}/assets`);
    url.searchParams.set('contentType', 'RESOURCE');
    url.searchParams.set('pageSize', PAGE_SIZE);
    for (const type of assetTypes) {
      url.searchParams.append('assetTypes', type);
    }
    for await (const page of this.pages(url)) {
      yield* page.assets ?? [];
    }
  }

  private async *pages(url: URL): AsyncGenerator<any> {
    let token: string | undefined;
    do {
      if (token) url.searchParams.set('pageToken', token);
      const page: any = await this.get(url);
      yield page;
      if (page.nextPageToken && page.nextPageToken === token) {
        // Stopping here would look like the rest had been deleted.
        throw new Error(`Google ${url.pathname} repeated a page token`);
      }
      token = page.nextPageToken || undefined;
    } while (token);
  }

  private async get(url: URL): Promise<unknown> {
    for (let attempt = 1; ; attempt++) {
      this.options.signal?.throwIfAborted();
      const headers = await this.options.auth.getRequestHeaders(url.href);
      const response = await this.fetchFn(url, {
        headers: { ...headers, accept: 'application/json' },
        signal: this.options.signal,
      });
      const retryable = response.status === 429 || response.status >= 500;
      if (retryable && attempt < MAX_ATTEMPTS) {
        const after = Number(response.headers.get('retry-after'));
        await this.sleep(after > 0 ? after * 1000 : 1000 * 2 ** (attempt - 1));
        continue;
      }
      const body: any = await response.json().catch(() => undefined);
      if (!response.ok || !body) {
        throw new GoogleApiError(
          url.pathname,
          response.status,
          body?.error?.message ?? (response.statusText || 'no details'),
        );
      }
      return body;
    }
  }
}
