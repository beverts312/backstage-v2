import {
  createServer,
  IncomingMessage,
  Server,
  ServerResponse,
} from 'node:http';
import { AddressInfo } from 'node:net';
import { RingLinkStore } from '../types';

export interface StubRequest {
  method: string;
  path: string;
  headers: IncomingMessage['headers'];
  body: string;
}

type Answer = (request: StubRequest, response: ServerResponse) => void;

export const json =
  (body: unknown, status = 200, headers: Record<string, string> = {}): Answer =>
  (_, response) => {
    response.writeHead(status, {
      'content-type': 'application/json',
      ...headers,
    });
    response.end(JSON.stringify(body));
  };

/** Answers like Ring. Refresh tokens work once, and only the last access token does. */
export class StubRing {
  readonly requests: StubRequest[] = [];
  readonly routes: Record<string, Answer> = {};
  tokens = { access: 'access-1', refresh: 'refresh-1' };
  refreshes = 0;
  onRefresh?: Answer;
  private readonly server: Server = createServer((request, response) =>
    this.handle(request, response),
  );

  async start(): Promise<string> {
    await new Promise<void>(resolve =>
      this.server.listen(0, '127.0.0.1', resolve),
    );
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  async stop() {
    this.server.closeAllConnections();
    await new Promise(resolve => this.server.close(resolve));
  }

  private async handle(message: IncomingMessage, response: ServerResponse) {
    let body = '';
    for await (const chunk of message) {
      body += chunk;
    }
    const request = {
      method: message.method!,
      path: message.url!,
      headers: message.headers,
      body,
    };
    this.requests.push(request);
    const path = request.path.split('?')[0];
    if (path === '/oauth/token') {
      if (this.onRefresh) {
        this.onRefresh(request, response);
        return;
      }
      const sent = new URLSearchParams(body).get('refresh_token');
      if (sent !== this.tokens.refresh) {
        json({ error: 'invalid_grant' }, 400)(request, response);
        return;
      }
      const number = ++this.refreshes + 1;
      this.tokens = {
        access: `access-${number}`,
        refresh: `refresh-${number}`,
      };
      json({
        access_token: this.tokens.access,
        refresh_token: this.tokens.refresh,
        expires_in: 14_400,
      })(request, response);
      return;
    }
    const signedIn =
      request.headers.authorization === `Bearer ${this.tokens.access}`;
    if (path.startsWith('/v1/') && !signedIn) {
      json({ errors: [{ code: 'UNAUTHORIZED' }] }, 401)(request, response);
      return;
    }
    const route = this.routes[`${request.method} ${path}`];
    (route ?? json({ errors: [{ code: 'NOT_FOUND' }] }, 404))(
      request,
      response,
    );
  }
}

/** Keeps the link in memory. Like a database, it does one update at a time. */
export class MemoryStore implements RingLinkStore {
  value?: string;
  /** Fails the next time that something should be stored. */
  failOnce = false;
  private last: Promise<unknown> = Promise.resolve();

  async read() {
    return this.value;
  }

  async update(
    change: (stored: string | undefined) => Promise<string | undefined>,
  ) {
    const run = this.last.then(async () => {
      const next = await change(this.value);
      if (this.failOnce) {
        this.failOnce = false;
        throw new Error('The database is gone');
      }
      this.value = next;
    });
    this.last = run.catch(() => {});
    await run;
  }
}
