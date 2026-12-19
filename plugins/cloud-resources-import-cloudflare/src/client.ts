/** The base of Cloudflare's v4 API. */
export const CLOUDFLARE_API = 'https://api.cloudflare.com/client/v4';

const PER_PAGE = 50;
const MAX_ATTEMPTS = 4;

interface Envelope<T> {
  success: boolean;
  errors?: { code?: number; message: string }[];
  result: T;
  result_info?: {
    page?: number;
    total_pages?: number;
    cursor?: string;
  };
}

/**
 * Cloudflare answered with an error.
 *
 * @public
 */
export class CloudflareApiError extends Error {
  constructor(
    readonly path: string,
    readonly status: number,
    readonly errors: { code?: number; message: string }[],
  ) {
    super(
      `Cloudflare ${path} failed with ${status}: ${
        errors
          .map(e => (e.code ? `${e.message} (${e.code})` : e.message))
          .join('; ') || 'no details'
      }`,
    );
    this.name = 'CloudflareApiError';
  }
}

/** Options for {@link CloudflareClient}. */
export interface CloudflareClientOptions {
  apiToken: string;
  fetch?: typeof fetch;
  baseUrl?: string;
  /** Waits between retries. Replaced in tests. */
  sleep?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
}

const defaultSleep = (ms: number) =>
  new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * A read-only client for the few Cloudflare endpoints the provider needs.
 * It follows page and cursor pagination and retries rate limits and
 * server errors.
 */
export class CloudflareClient {
  private readonly fetchFn: typeof fetch;
  private readonly baseUrl: string;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly options: CloudflareClientOptions) {
    this.fetchFn = options.fetch ?? fetch;
    this.baseUrl = (options.baseUrl ?? CLOUDFLARE_API).replace(/\/+$/, '');
    this.sleep = options.sleep ?? defaultSleep;
  }

  /** One request, with retries. */
  async get<T>(
    path: string,
    query: Record<string, string> = {},
  ): Promise<Envelope<T>> {
    const url = new URL(`${this.baseUrl}${path}`);
    for (const [key, value] of Object.entries(query)) {
      url.searchParams.set(key, value);
    }
    for (let attempt = 1; ; attempt++) {
      this.options.signal?.throwIfAborted();
      const response = await this.fetchFn(url, {
        headers: {
          authorization: `Bearer ${this.options.apiToken}`,
          accept: 'application/json',
        },
        signal: this.options.signal,
      });
      const retryable = response.status === 429 || response.status >= 500;
      if (retryable && attempt < MAX_ATTEMPTS) {
        const after = Number(response.headers.get('retry-after'));
        await this.sleep(
          Number.isFinite(after) && after > 0
            ? after * 1000
            : 500 * 2 ** (attempt - 1),
        );
        continue;
      }
      let body: Envelope<T> | undefined;
      try {
        body = (await response.json()) as Envelope<T>;
      } catch {
        body = undefined;
      }
      if (!response.ok || !body?.success) {
        throw new CloudflareApiError(
          path,
          response.status,
          body?.errors ?? [{ message: response.statusText }],
        );
      }
      return body;
    }
  }

  /**
   * Every item of a list endpoint, following either page numbers or a
   * cursor. `pick` gets the items out of results that aren't a plain array.
   */
  async list<T>(
    path: string,
    options: {
      query?: Record<string, string>;
      pick?: (result: any) => T[];
    } = {},
  ): Promise<T[]> {
    const pick = options.pick ?? ((result: any) => result as T[]);
    const items: T[] = [];
    let page = 1;
    let cursor: string | undefined;
    for (;;) {
      const query: Record<string, string> = {
        ...options.query,
        per_page: String(PER_PAGE),
      };
      if (cursor) query.cursor = cursor;
      else query.page = String(page);
      const body = await this.get<unknown>(path, query);
      items.push(...(pick(body.result) ?? []));
      const info = body.result_info ?? {};
      if (info.cursor) {
        if (info.cursor === cursor) break; // a stuck cursor; don't loop
        cursor = info.cursor;
      } else if (info.total_pages && page < info.total_pages && !cursor) {
        page += 1;
      } else {
        break;
      }
    }
    return items;
  }
}
