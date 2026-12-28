import { GoogleAuth } from 'google-auth-library';
import { NotFoundError, ServiceUnavailableError } from '@backstage/errors';
import { NestConfig } from './config';
import { NestCommandError, stopped, tooMany, unavailable } from './errors';
import { ApiCommand, ApiDevice, ApiEvent } from './google';
import { NestLimits } from './limits';

interface Answer {
  status: number;
  body: any;
  /** By Google's clock, which events use too. Only exact to a second. */
  at: number;
  retryAfterMs?: number;
}

const NOT_GOOGLE = 'the answer was not what Google sends';
const PULL_TIMEOUT_MS = 90_000;
/** Before the token really expires. */
const TOKEN_MARGIN_MS = 5 * 60_000;

class TimeoutError extends ServiceUnavailableError {
  constructor() {
    super('Could not use Nest: Google did not answer in time');
  }
}

function messageOf({ status, body }: Answer): string {
  const message = body?.error?.message;
  return typeof message === 'string'
    ? message.slice(0, 200)
    : `it answered with status ${status}`;
}

/**
 * Speaks HTTP with Google. A command that Google refuses is a
 * `NestCommandError`, too many requests a `NestRateLimitError`, and any other
 * failure a `ServiceUnavailableError`. None includes a secret or a token.
 */
export class GoogleClient {
  private readonly urls: { token: string; devices: string; pubsub: string };
  private readonly pubsubAuth?: GoogleAuth;
  private accessToken?: { value: string; expiresAt: number };
  private signingIn?: Promise<string>;
  private pausedUntil = -Infinity;

  constructor(
    private readonly config: NestConfig,
    private readonly limits: NestLimits,
    private readonly signal: AbortSignal,
  ) {
    const { apiUrl, events } = config;
    this.urls = apiUrl
      ? { token: `${apiUrl}/token`, devices: apiUrl, pubsub: apiUrl }
      : {
          token: 'https://oauth2.googleapis.com/token',
          devices: 'https://smartdevicemanagement.googleapis.com',
          pubsub: 'https://pubsub.googleapis.com',
        };
    if (events && !apiUrl) {
      this.pubsubAuth = new GoogleAuth({
        scopes: ['https://www.googleapis.com/auth/pubsub'],
        ...(events.keyFile && { keyFilename: events.keyFile }),
      });
    }
  }

  /** `at` is when this was so, or up to a second before. */
  async listDevices(): Promise<{ devices: ApiDevice[]; at: number }> {
    const devices: ApiDevice[] = [];
    let at = Infinity;
    let pageToken = '';
    do {
      const query = pageToken && `?${new URLSearchParams({ pageToken })}`;
      const answer = await this.callDevices(
        'GET',
        `enterprises/${this.config.projectId}/devices${query}`,
      );
      if (answer.status !== 200) {
        throw unavailable(messageOf(answer));
      }
      // Google leaves out an empty list.
      const page = answer.body.devices ?? [];
      if (!Array.isArray(page)) {
        throw unavailable(NOT_GOOGLE);
      }
      devices.push(...page);
      at = Math.min(at, answer.at);
      pageToken = answer.body.nextPageToken ?? '';
    } while (pageToken);
    return { devices, at };
  }

  /** Gives when it was done, like `listDevices`. */
  async execute(deviceName: string, command: ApiCommand): Promise<number> {
    const answer = await this.callDevices(
      'POST',
      `${deviceName}:executeCommand`,
      command,
    );
    if (answer.status === 404) {
      throw new NotFoundError('Nest does not have this thermostat any more');
    }
    if (answer.status >= 400 && answer.status < 500) {
      throw new NestCommandError(
        `Google refused the change: ${messageOf(answer)}`,
      );
    }
    if (answer.status !== 200) {
      throw unavailable(messageOf(answer));
    }
    return answer.at;
  }

  /** Waits a while for events if there are none, so can give an empty list. */
  async pullEvents(): Promise<{ events: ApiEvent[]; ackIds: string[] }> {
    const { receivedMessages = [] } = await this.callPubsub('pull', {
      maxMessages: 100,
    }).catch(error => {
      // How long Google waits for an event is up to Google.
      if (error instanceof TimeoutError) {
        return {};
      }
      throw error;
    });
    if (!Array.isArray(receivedMessages)) {
      throw unavailable(NOT_GOOGLE);
    }
    const events: ApiEvent[] = [];
    for (const { message } of receivedMessages) {
      try {
        const event = JSON.parse(
          Buffer.from(message.data, 'base64').toString('utf8'),
        );
        if (event && typeof event === 'object') {
          events.push(event);
        }
      } catch {
        // It would come again and again, so it is acknowledged like the others.
      }
    }
    return { events, ackIds: receivedMessages.map(({ ackId }) => ackId) };
  }

  async acknowledge(ackIds: string[]) {
    await this.callPubsub('acknowledge', { ackIds });
  }

  private async callPubsub(action: string, body: object): Promise<any> {
    let token: string | null | undefined;
    if (this.pubsubAuth) {
      try {
        token = await this.pubsubAuth.getAccessToken();
      } catch (error) {
        // Its message can say where the key is, but not what is in it.
        throw unavailable(
          `could not sign in to Pub/Sub: ${(error as Error).message}`,
        );
      }
    } else {
      token = await this.getToken();
    }
    const answer = await this.send(
      `${this.urls.pubsub}/v1/${this.config.events!.subscription}:${action}`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
      },
      PULL_TIMEOUT_MS,
    );
    if (answer.status !== 200) {
      throw unavailable(`Pub/Sub said: ${messageOf(answer)}`);
    }
    return answer.body;
  }

  private async callDevices(
    method: string,
    path: string,
    body?: object,
  ): Promise<Answer> {
    for (let attempt = 1; ; attempt++) {
      const token = await this.getToken();
      const pause = this.pausedUntil - performance.now();
      if (pause > 0) {
        throw tooMany(pause);
      }
      const answer = await this.send(`${this.urls.devices}/v1/${path}`, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(body && { 'content-type': 'application/json' }),
        },
        ...(body && { body: JSON.stringify(body) }),
      });
      if (answer.status === 401) {
        if (this.accessToken?.value === token) {
          this.accessToken = undefined;
        }
        if (attempt === 1) {
          continue;
        }
        throw unavailable('Google does not accept the sign-in');
      }
      if (answer.status === 429) {
        // Asking again would use up what is allowed next.
        const pauseMs = answer.retryAfterMs ?? this.limits.pauseMs;
        this.pausedUntil = performance.now() + pauseMs;
        throw tooMany(pauseMs);
      }
      return answer;
    }
  }

  private async getToken(): Promise<string> {
    if (this.accessToken && performance.now() < this.accessToken.expiresAt) {
      return this.accessToken.value;
    }
    this.signingIn ??= this.signIn().finally(() => {
      this.signingIn = undefined;
    });
    return this.signingIn;
  }

  private async signIn(): Promise<string> {
    const { clientId, clientSecret, refreshToken } = this.config;
    const { status, body } = await this.send(this.urls.token, {
      method: 'POST',
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });
    if (body.error === 'invalid_grant') {
      throw unavailable(
        'the sign-in has expired or was revoked. Link the home again for a new nest.refreshToken',
      );
    }
    if (body.error === 'invalid_client') {
      throw unavailable(
        'Google does not accept nest.clientId and nest.clientSecret',
      );
    }
    if (status !== 200) {
      throw unavailable(`signing in failed with status ${status}`);
    }
    const { access_token: value, expires_in: seconds } = body;
    if (typeof value !== 'string' || !(seconds > 0)) {
      throw unavailable(NOT_GOOGLE);
    }
    const lifetimeMs = seconds * 1000;
    this.accessToken = {
      value,
      expiresAt:
        performance.now() +
        Math.max(lifetimeMs - TOKEN_MARGIN_MS, lifetimeMs / 2),
    };
    return value;
  }

  private async send(
    url: string,
    init: RequestInit,
    timeoutMs = this.limits.requestTimeoutMs,
  ): Promise<Answer> {
    let response: Response;
    let text: string;
    try {
      response = await fetch(url, {
        ...init,
        // A redirect would send the token somewhere else.
        redirect: 'error',
        signal: AbortSignal.any([this.signal, AbortSignal.timeout(timeoutMs)]),
      });
      text = await response.text();
    } catch (error) {
      if (this.signal.aborted) {
        throw stopped();
      }
      const { name, message, cause } = error as Error;
      if (name === 'TimeoutError') {
        throw new TimeoutError();
      }
      throw unavailable((cause as Error | undefined)?.message || message);
    }
    let body: any;
    try {
      body = JSON.parse(text);
    } catch {
      // Errors can have another body, and need no more than their status.
    }
    if (!body || typeof body !== 'object') {
      if (response.ok) {
        throw unavailable(NOT_GOOGLE);
      }
      body = {};
    }
    const seconds = Number(response.headers.get('retry-after') || NaN);
    const at = Date.parse(response.headers.get('date') ?? '');
    return {
      status: response.status,
      body,
      at: Number.isNaN(at) ? Date.now() : at,
      ...(seconds >= 0 && { retryAfterMs: seconds * 1000 }),
    };
  }
}
