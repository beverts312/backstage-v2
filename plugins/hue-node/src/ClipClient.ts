import http from 'http';
import https from 'https';
import { HueBridgeConfig } from './config';
import { ClipEvent, ClipLightUpdate, ClipResource } from './clip';

const REQUEST_TIMEOUT_MS = 10_000;
const KEEP_ALIVE_MS = 30_000;

export interface ClipResponse {
  status: number;
  /** What the bridge says went wrong, if anything. */
  errors: string[];
  data: ClipResource[];
}

export interface ClipEventStream {
  /** Settles when the stream ends: resolves if closed, or rejects. */
  done: Promise<void>;
  close(): void;
}

/** Speaks HTTP with one bridge. Errors never include the application key. */
export class ClipClient {
  private readonly agent: http.Agent;
  private readonly lib: typeof http | typeof https;

  constructor(private readonly config: HueBridgeConfig) {
    if (config.certificate) {
      this.lib = https;
      this.agent = new https.Agent({
        keepAlive: true,
        ca: config.certificate,
        // Trust exactly this certificate, even if it was issued by a CA that
        // is not given.
        allowPartialTrustChain: true,
        // A bridge's certificate names its ID, not its address.
        checkServerIdentity: (_host, certificate) => {
          const name = String(certificate.subject?.CN ?? '').toLowerCase();
          return name === config.bridgeId
            ? undefined
            : new Error(
                `the certificate is for '${name}', not for bridge '${config.bridgeId}'`,
              );
        },
      });
    } else {
      this.lib = http;
      this.agent = new http.Agent({ keepAlive: true });
    }
  }

  getAll(): Promise<ClipResponse> {
    return this.send('GET', '/clip/v2/resource');
  }

  update(
    type: string,
    id: string,
    body: ClipLightUpdate,
  ): Promise<ClipResponse> {
    return this.send(
      'PUT',
      `/clip/v2/resource/${encodeURIComponent(type)}/${encodeURIComponent(id)}`,
      body,
    );
  }

  /** Resolves when the bridge has accepted the stream. */
  openEvents(
    onEvents: (events: ClipEvent[]) => void,
  ): Promise<ClipEventStream> {
    return new Promise((resolve, reject) => {
      const request = this.request('GET', '/eventstream/clip/v2', {
        accept: 'text/event-stream',
      });
      request.setTimeout(REQUEST_TIMEOUT_MS, () =>
        request.destroy(new Error('timed out')),
      );
      request.on('error', reject);
      request.on('response', response => {
        if (response.statusCode !== 200) {
          response.resume();
          reject(new Error(describeStatus(response.statusCode)));
          return;
        }
        // Silence is normal: the bridge only sends changes. TCP keep-alive
        // notices when the bridge is gone.
        request.setTimeout(0);
        request.socket?.setKeepAlive(true, KEEP_ALIVE_MS);

        let closed = false;
        const done = new Promise<void>((end, fail) => {
          response.on('close', () =>
            closed ? end() : fail(new Error('the event stream ended')),
          );
          response.on('error', error => (closed ? end() : fail(error)));
        });
        // The caller may not be waiting yet when the stream ends.
        done.catch(() => {});

        response.setEncoding('utf8');
        let buffer = '';
        response.on('data', (chunk: string) => {
          buffer += chunk;
          const messages = buffer.split(/\r?\n\r?\n/);
          buffer = messages.pop()!;
          for (const message of messages) {
            const data = message
              .split(/\r?\n/)
              .filter(line => line.startsWith('data:'))
              .map(line => line.slice(5))
              .join('\n');
            if (data) {
              try {
                onEvents(JSON.parse(data));
              } catch (error) {
                // Something was missed, so reconnect and read it all again.
                response.destroy(new Error(`bad event: ${error}`));
                return;
              }
            }
          }
        });
        resolve({
          done,
          close() {
            closed = true;
            request.destroy();
          },
        });
      });
      request.end();
    });
  }

  close() {
    this.agent.destroy();
  }

  private request(
    method: string,
    path: string,
    headers: http.OutgoingHttpHeaders,
  ) {
    return this.lib.request(`${this.config.url}${path}`, {
      method,
      agent: this.agent,
      headers: {
        ...headers,
        'hue-application-key': this.config.applicationKey,
      },
    });
  }

  private send(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<ClipResponse> {
    return new Promise((resolve, reject) => {
      const payload = body === undefined ? undefined : JSON.stringify(body);
      const request = this.request(method, path, {
        accept: 'application/json',
        ...(payload
          ? {
              'content-type': 'application/json',
              'content-length': Buffer.byteLength(payload),
            }
          : {}),
      });
      const timer = setTimeout(
        () => request.destroy(new Error('timed out')),
        REQUEST_TIMEOUT_MS,
      );
      request.on('close', () => clearTimeout(timer));
      request.on('error', reject);
      request.on('response', response => {
        const chunks: Buffer[] = [];
        response.on('error', reject);
        response.on('data', chunk => chunks.push(chunk));
        response.on('end', () => {
          const status = response.statusCode ?? 0;
          let json: any;
          try {
            json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          } catch {
            json = undefined;
          }
          const errors = (Array.isArray(json?.errors) ? json.errors : [])
            .map((error: any) => error?.description)
            .filter(Boolean);
          if (status >= 400 && !errors.length) {
            errors.push(describeStatus(status));
          }
          if (status < 400 && !Array.isArray(json?.data)) {
            errors.push('the answer was not what a Hue bridge sends');
          }
          resolve({ status, errors, data: json?.data ?? [] });
        });
      });
      request.end(payload);
    });
  }
}

export function describeStatus(status?: number): string {
  return status === 401 || status === 403
    ? 'the bridge refused the application key'
    : `the bridge answered with status ${status}`;
}
