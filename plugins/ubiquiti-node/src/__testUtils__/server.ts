import http from 'http';
import https from 'https';
import { AddressInfo } from 'net';
import { TestCertificate } from './certificates';

export const API_KEY = 'very-secret-key';
export const BASE = '/proxy/network/integration/v1';

export type Handler = (
  url: URL,
  request: http.IncomingMessage,
) => { status?: number; headers?: Record<string, string>; body?: unknown };

/** Answers with one page of `items`, as the API does. */
export function pageOf(items: object[], url: URL) {
  const offset = Number(url.searchParams.get('offset') ?? 0);
  const limit = Math.min(Number(url.searchParams.get('limit') ?? 25), 200);
  const data = items.slice(offset, offset + limit);
  return {
    body: { offset, limit, count: data.length, totalCount: items.length, data },
  };
}

export class TestServer {
  private constructor(
    private readonly server: http.Server | https.Server,
    readonly url: string,
    readonly requests: string[],
  ) {}

  static async start(handler: Handler, tls?: TestCertificate) {
    const requests: string[] = [];
    const listener: http.RequestListener = (request, response) => {
      const url = new URL(request.url!, 'http://localhost');
      const path = url.pathname.replace(BASE, '');
      requests.push(`${path}${url.search}`);
      url.pathname = path;
      const { status = 200, headers, body } = handler(url, request);
      response.writeHead(status, headers);
      response.end(typeof body === 'string' ? body : JSON.stringify(body));
    };
    const server = tls
      ? https.createServer(tls, listener)
      : http.createServer(listener);
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    return new TestServer(
      server,
      `${tls ? 'https' : 'http'}://127.0.0.1:${port}`,
      requests,
    );
  }

  async close() {
    this.server.closeAllConnections();
    await new Promise(done => this.server.close(done));
  }
}
