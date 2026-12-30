import { ServiceUnavailableError } from '@backstage/errors';
import { RingConfig } from './config';
import {
  notFound,
  RingLinkError,
  RingNotReadyError,
  stopped,
  tooMany,
  unavailable,
} from './errors';
import { RingLink, RingLinks, RingTokens } from './RingLinks';

/** Ring wants one, and it says nothing about who runs this. */
const USER_AGENT = 'BackstageRing/1.0';
const REQUEST_TIMEOUT_MS = 30_000;
const PAUSE_MS = 10_000;
const MAX_REDIRECTS = 3;

export const NOT_RING = 'the answer was not what Ring sends';

export interface RingRequest {
  method?: string;
  json?: object;
  /** An SDP offer. */
  sdp?: string;
  /** Signs in as this account, and not as the linked one. */
  as?: RingLink;
  /** Statuses to give back, besides those of success. */
  allow?: number[];
}

/** All of an answer that is small. */
export async function readBody(response: Response): Promise<Buffer> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(unavailable('it did not answer in time')),
      REQUEST_TIMEOUT_MS,
    );
  });
  const body = response.arrayBuffer().catch(() => {
    throw unavailable('the connection failed during the answer');
  });
  try {
    return Buffer.from(await Promise.race([body, timeout]));
  } finally {
    clearTimeout(timer);
  }
}

/** What Ring calls the problem, such as `MEDIA_NOT_FOUND`. Never its text, which can have more. */
async function codeOf(response: Response): Promise<string | undefined> {
  try {
    const { errors, error } = JSON.parse(
      (await readBody(response)).toString('utf8'),
    );
    const code = errors?.[0]?.code ?? error;
    return /^[A-Za-z_]{1,60}$/.test(code) ? code : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Speaks HTTP with Ring. Its errors never have a token, a secret, an ID or a URL.
 */
export class RingClient {
  readonly links: RingLinks;
  private readonly urls: { token: string; api: string };
  private pausedUntil = -Infinity;

  constructor(
    private readonly config: RingConfig,
    private readonly signal: AbortSignal,
  ) {
    const { apiUrl, tokenKey } = config;
    this.links = new RingLinks({
      tokenKey,
      refresh: link => this.refresh(link),
    });
    this.urls = {
      token: `${apiUrl ?? 'https://oauth.ring.com'}/oauth/token`,
      api: apiUrl ?? 'https://api.amazonvision.com',
    };
  }

  private async refresh(link: RingLink): Promise<RingTokens> {
    const tokens = await this.grant(link.hardwareId, {
      grant_type: 'refresh_token',
      refresh_token: link.refreshToken,
    });
    if (!tokens) {
      throw new RingLinkError('expired');
    }
    return tokens;
  }

  /** Undefined if Ring doesn't accept the code, which works once and for a minute. */
  async exchange(
    code: string,
    hardwareId: string,
  ): Promise<RingTokens | undefined> {
    return this.grant(hardwareId, { grant_type: 'authorization_code', code });
  }

  private async grant(
    hardwareId: string,
    params: Record<string, string>,
  ): Promise<RingTokens | undefined> {
    const { clientId, clientSecret } = this.config;
    const response = await this.send(this.urls.token, {
      method: 'POST',
      headers: { 'user-agent': USER_AGENT, hardware_id: hardwareId },
      body: new URLSearchParams({
        ...params,
        client_id: clientId,
        client_secret: clientSecret,
      }),
    });
    if (!response.ok) {
      const code = await codeOf(response);
      if (code === 'invalid_grant') {
        return undefined;
      }
      throw unavailable(
        code === 'invalid_client'
          ? 'it does not accept ring.clientId and ring.clientSecret'
          : `getting tokens failed with status ${response.status}`,
      );
    }
    const body = await this.readJson(response);
    const { access_token, refresh_token, expires_in } = body;
    if (
      typeof access_token !== 'string' ||
      typeof refresh_token !== 'string' ||
      !(expires_in > 0)
    ) {
      throw unavailable(NOT_RING);
    }
    return {
      accessToken: access_token,
      refreshToken: refresh_token,
      expiresAt: Date.now() + expires_in * 1000,
    };
  }

  async getJson(path: string, request?: RingRequest): Promise<any> {
    return this.readJson(await this.call(path, request));
  }

  /** Signs in as the linked account, unless `as` is another. `path` can be a full URL of the API. */
  async call(path: string, request: RingRequest = {}): Promise<Response> {
    let refusedToken: string | undefined;
    for (;;) {
      const link = request.as ?? (await this.links.get(refusedToken));
      const pause = this.pausedUntil - performance.now();
      if (pause > 0) {
        throw tooMany(pause);
      }
      const response = await this.follow(new URL(this.apiUrl(path)), {
        link,
        request,
      });
      if (response.ok || request.allow?.includes(response.status)) {
        return response;
      }
      if (response.status === 401 && !refusedToken && !request.as) {
        await response.body?.cancel();
        refusedToken = link.accessToken;
        continue;
      }
      throw await this.toError(response);
    }
  }

  /** The URL of something in the API, or an error if it is anywhere else. */
  apiUrl(value: string | null): string {
    // A fake one can have a path of its own, which a path of Ring comes after.
    const url =
      value &&
      URL.parse(value.startsWith('/') ? `${this.urls.api}${value}` : value);
    if (!url || url.origin !== new URL(this.urls.api).origin) {
      throw unavailable(NOT_RING);
    }
    return url.href;
  }

  private async follow(
    first: URL,
    { link, request }: { link: RingLink; request: RingRequest },
  ): Promise<Response> {
    const { method = 'GET', json, sdp } = request;
    const identity = { 'user-agent': USER_AGENT, hardware_id: link.hardwareId };
    const type = (json && 'application/json') ?? (sdp && 'application/sdp');
    let url = first;
    let response = await this.send(url.href, {
      method,
      headers: {
        ...identity,
        authorization: `Bearer ${link.accessToken}`,
        ...(type && { 'content-type': type }),
      },
      body: json ? JSON.stringify(json) : sdp,
    });
    for (let i = 0; i < MAX_REDIRECTS; i++) {
      const location = response.headers.get('location');
      if (response.status < 300 || response.status > 399 || !location) {
        break;
      }
      await response.body?.cancel();
      const next = URL.parse(location, url);
      // Only a fake Ring has http, on this machine.
      if (!next || (next.protocol !== 'https:' && next.origin !== url.origin)) {
        throw unavailable(NOT_RING);
      }
      // The place of a file is signed, and has no need for the token.
      const isApi = next.origin === first.origin;
      url = next;
      response = await this.send(url.href, {
        headers: {
          ...identity,
          ...(isApi && { authorization: `Bearer ${link.accessToken}` }),
        },
      });
    }
    return response;
  }

  private async toError(response: Response): Promise<Error> {
    const { status, headers } = response;
    if (status === 429) {
      await response.body?.cancel();
      const seconds = Number(headers.get('retry-after') || NaN);
      const pauseMs = seconds >= 0 ? seconds * 1000 : PAUSE_MS;
      this.pausedUntil = performance.now() + pauseMs;
      return tooMany(pauseMs);
    }
    const code = await codeOf(response);
    if (code === 'TIME_RANGE_NOT_AUTHORIZED') {
      return notFound(
        'Ring only gives what is from after the account was linked',
      );
    }
    if (code === 'LIVE_VIEW_DISABLED') {
      return new ServiceUnavailableError(
        'Live view is off at Ring for this device',
      );
    }
    if (code === 'DEVICE_ENCRYPTED') {
      return new ServiceUnavailableError(
        'The device has end-to-end encryption, so only the Ring app can show it',
      );
    }
    switch (status) {
      case 404:
        return notFound('Ring does not have this device any more');
      case 416:
        return notFound('Ring has no recording or image of this time');
      case 422:
        return notFound('Ring can not read this recording');
      case 425:
        return new RingNotReadyError('Ring is not done with this recording');
      case 401:
        return unavailable('it does not accept the sign-in');
      default:
        return unavailable(
          `it answered with status ${status}${code ? ` (${code})` : ''}`,
        );
    }
  }

  private async readJson(response: Response): Promise<any> {
    const text = (await readBody(response)).toString('utf8');
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw unavailable(NOT_RING);
    }
    if (!body || typeof body !== 'object') {
      throw unavailable(NOT_RING);
    }
    return body;
  }

  /** The timeout is for the start of the answer, as a recording can take long. */
  private async send(url: string, init: RequestInit): Promise<Response> {
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await fetch(url, {
        ...init,
        redirect: 'manual',
        signal: AbortSignal.any([this.signal, timeout.signal]),
      });
    } catch (error) {
      if (this.signal.aborted) {
        throw stopped();
      }
      if (timeout.signal.aborted) {
        throw unavailable('it did not answer in time');
      }
      // Has at most the name of the host.
      const { code } = ((error as Error).cause ?? {}) as { code?: string };
      throw unavailable(`the connection failed${code ? ` (${code})` : ''}`);
    } finally {
      clearTimeout(timer);
    }
  }
}
