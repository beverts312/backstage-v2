import http from 'http';
import https from 'https';
import tls from 'tls';
import { X509Certificate } from 'crypto';
import { setTimeout as sleep } from 'timers/promises';
import { NotFoundError, ServiceUnavailableError } from '@backstage/errors';
import WebSocket from 'ws';
import { UbiquitiConsoleConfig } from './config';

const REQUEST_TIMEOUT_MS = 10_000;
const MAX_RETRIES = 3;
const MAX_WAIT_MS = 10_000;
const PING_INTERVAL_MS = 30_000;
const MAX_MESSAGE_BYTES = 4 * 1024 * 1024;

/** A binary answer of a console. @public */
export interface UbiquitiBinary {
  contentType?: string;
  data: Buffer;
}

/** What to do with what a WebSocket receives. @public */
export interface UbiquitiSocketHandlers {
  /** Gets each message, as text. */
  onMessage(message: string): void;
  /**
   * The connection was lost, or the console closed it. Not called if this side
   * closed it.
   */
  onClose(): void;
}

/** An open WebSocket. @public */
export interface UbiquitiSocket {
  close(): void;
}

/**
 * The console answered, but with an error. Without this, it couldn't be reached or gave
 * something else than it should.
 *
 * @public
 */
export class UbiquitiAnswerError extends ServiceUnavailableError {
  constructor(
    message: string,
    /** The HTTP status. */
    readonly status: number,
  ) {
    super(message);
  }
}

/** An answer without a `value` is a refusal, explained by its `status`. */
interface Answer<T> {
  status: number;
  retryAfter?: number;
  value?: T;
}

/**
 * A connection to one UniFi console, for the API of any of its applications.
 * Paths start with that of the application, such as `/proxy/network/`.
 *
 * It checks the console's certificate for every request and WebSocket, and
 * tries again when the console gets too many requests. A path that doesn't
 * exist is a `NotFoundError`, and every other failure a
 * `ServiceUnavailableError`. None includes the API key.
 *
 * @public
 */
export class UbiquitiConsoleConnection {
  private readonly agent: http.Agent;
  private readonly lib: typeof http | typeof https;
  private readonly retryMs: number;
  private readonly sockets = new Set<WebSocket>();
  private closed = false;

  constructor(
    private readonly config: UbiquitiConsoleConfig,
    options: {
      /** The first wait after a 429 that doesn't say how long to wait. */
      retryMs?: number;
    } = {},
  ) {
    this.retryMs = options.retryMs ?? 1_000;
    const { certificate } = config;
    if (config.url.startsWith('http:')) {
      this.lib = http;
      this.agent = new http.Agent({ keepAlive: true });
      return;
    }
    this.lib = https;
    // Explicit, so that NODE_TLS_REJECT_UNAUTHORIZED can't turn it off.
    const verified = { keepAlive: true, rejectUnauthorized: true };
    if (certificate) {
      const { fingerprint256 } = new X509Certificate(certificate);
      this.agent = new https.Agent({
        ...verified,
        ca: certificate,
        // Trust exactly this certificate, even if it was issued by a CA that
        // is not given.
        allowPartialTrustChain: true,
        // A console's own certificate does not name its address, but being
        // that very certificate is proof enough. One issued by a given CA
        // still has to be for this host.
        checkServerIdentity: (host, peer) =>
          peer.fingerprint256 === fingerprint256
            ? undefined
            : tls.checkServerIdentity(host, peer),
      });
    } else {
      this.agent = new https.Agent(verified);
    }
  }

  /** Gets a JSON object or array. */
  async getJson<T extends object>(path: string): Promise<T> {
    const { data } = await this.retrying(() =>
      this.send(path, 'application/json'),
    );
    try {
      const json = JSON.parse(data.toString('utf8'));
      if (json && typeof json === 'object') {
        return json;
      }
    } catch {
      // reported below
    }
    throw this.unavailable('the answer was not what a UniFi console sends');
  }

  /** Gets something such as an image, and fails if it is over `maxBytes`. */
  getBinary(
    path: string,
    options: { maxBytes: number; accept?: string },
  ): Promise<UbiquitiBinary> {
    return this.retrying(() =>
      this.send(path, options.accept ?? '*/*', options.maxBytes),
    );
  }

  /**
   * Opens a WebSocket. It doesn't reconnect by itself, but does notice when
   * the console no longer answers.
   */
  openWebSocket(
    path: string,
    handlers: UbiquitiSocketHandlers,
  ): Promise<UbiquitiSocket> {
    return this.retrying(() => this.connect(path, handlers));
  }

  /** Makes the error for an answer that can't be used. */
  unavailable(reason: string): ServiceUnavailableError {
    return new ServiceUnavailableError(
      `Could not read the UniFi console '${this.config.name}': ${reason}`,
    );
  }

  /** Closes everything, including the WebSockets. */
  close() {
    this.closed = true;
    this.sockets.forEach(socket => socket.terminate());
    this.agent.destroy();
  }

  private async retrying<T>(request: () => Promise<Answer<T>>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      if (this.closed) {
        throw this.unavailable('the connection was closed');
      }
      let answer;
      try {
        answer = await request();
      } catch (error) {
        throw this.unavailable(describeError(error as Error));
      }
      const { status, retryAfter, value } = answer;
      if (value !== undefined) {
        return value;
      }
      if (status === 404) {
        throw new NotFoundError(
          `The UniFi console '${this.config.name}' does not have what was asked for`,
        );
      }
      if (status !== 429 || attempt >= MAX_RETRIES) {
        throw new UbiquitiAnswerError(
          this.unavailable(describeStatus(status)).message,
          status,
        );
      }
      await sleep(
        Math.min(retryAfter ?? this.retryMs * 2 ** attempt, MAX_WAIT_MS),
      );
    }
  }

  private send(
    path: string,
    accept: string,
    maxBytes = Infinity,
  ): Promise<Answer<UbiquitiBinary>> {
    return new Promise((resolve, reject) => {
      const request = this.lib.request(`${this.config.url}${path}`, {
        agent: this.agent,
        headers: { accept, 'x-api-key': this.config.apiKey },
      });
      const timer = setTimeout(
        () => request.destroy(new Error('timed out')),
        REQUEST_TIMEOUT_MS,
      );
      request.on('close', () => clearTimeout(timer));
      request.on('error', reject);
      request.on('response', response => {
        response.on('error', reject);
        if (response.statusCode !== 200) {
          response.on('end', () => resolve(refusal(response)));
          response.resume();
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on('data', chunk => {
          size += chunk.length;
          if (size > maxBytes) {
            reject(new Error(`the answer is over ${maxBytes} bytes`));
            request.destroy();
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () =>
          resolve({
            status: 200,
            value: {
              contentType: response.headers['content-type'],
              data: Buffer.concat(chunks),
            },
          }),
        );
      });
      request.end();
    });
  }

  private connect(
    path: string,
    handlers: UbiquitiSocketHandlers,
  ): Promise<Answer<UbiquitiSocket>> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(
        `${this.config.url.replace(/^http/, 'ws')}${path}`,
        {
          agent: this.agent,
          headers: { 'x-api-key': this.config.apiKey },
          handshakeTimeout: REQUEST_TIMEOUT_MS,
          maxPayload: MAX_MESSAGE_BYTES,
        },
      );
      this.sockets.add(socket);
      let opened = false;
      let closedHere = false;
      let alive = true;
      let pings: NodeJS.Timeout | undefined;

      socket.on('unexpected-response', (_request, response) => {
        resolve(refusal(response));
        socket.terminate();
      });
      // Once it is open, an error is always followed by `close`.
      socket.on('error', reject);
      socket.on('open', () => {
        opened = true;
        // A console that loses power doesn't close its connections.
        pings = setInterval(() => {
          if (!alive) {
            socket.terminate();
            return;
          }
          alive = false;
          socket.ping();
        }, PING_INTERVAL_MS);
        pings.unref();
        resolve({
          status: 101,
          value: {
            close: () => {
              closedHere = true;
              socket.terminate();
            },
          },
        });
      });
      socket.on('pong', () => {
        alive = true;
      });
      socket.on('message', data => {
        alive = true;
        if (!closedHere && !this.closed) {
          handlers.onMessage(data.toString());
        }
      });
      socket.on('close', () => {
        clearInterval(pings);
        this.sockets.delete(socket);
        if (opened && !closedHere && !this.closed) {
          handlers.onClose();
        }
      });
    });
  }
}

function refusal(response: http.IncomingMessage): Answer<never> {
  const seconds = Number(response.headers['retry-after'] || NaN);
  return {
    status: response.statusCode ?? 0,
    ...(seconds >= 0 && { retryAfter: seconds * 1000 }),
  };
}

function describeStatus(status: number): string {
  if (status === 401 || status === 403) {
    return 'it refused the API key';
  }
  return status === 429
    ? 'it is getting too many requests'
    : `it answered with status ${status}`;
}

function describeError(error: Error & { code?: string }): string {
  return [
    'DEPTH_ZERO_SELF_SIGNED_CERT',
    'SELF_SIGNED_CERT_IN_CHAIN',
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
    'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  ].includes(error.code ?? '')
    ? 'its certificate is not trusted; check `certificate` in config'
    : error.message || error.code || 'the connection failed';
}
