import { randomUUID } from 'node:crypto';
import {
  createServer,
  IncomingMessage,
  Server,
  ServerResponse,
} from 'node:http';
import { AddressInfo } from 'node:net';
import { pipeline } from 'node:stream/promises';
import { MediaStore } from '@beverts312/backstage-plugin-media-node';

/**
 * Serves one file of a store to ffmpeg, only on this machine and at an address that can't
 * be guessed. So ffmpeg can go back and forth in it, wherever the file is, and neither
 * needs a copy nor access to anything else.
 */
export class SourceServer {
  /** Set if the store couldn't be read, which isn't the fault of the file. */
  failure?: Error;
  private readonly secret = randomUUID();
  private readonly server: Server;

  private constructor(
    private readonly store: MediaStore,
    private readonly path: string,
    private readonly size: number,
  ) {
    this.server = createServer((req, res) => {
      this.handle(req, res).catch(error => {
        if (error.code !== 'ERR_STREAM_PREMATURE_CLOSE') {
          this.failure ??= error;
        }
        res.destroy();
      });
    });
  }

  static async start(store: MediaStore, path: string, size: number) {
    const source = new SourceServer(store, path, size);
    await new Promise<void>((resolve, reject) => {
      source.server.once('error', reject).listen(0, '127.0.0.1', resolve);
    });
    return source;
  }

  get url(): string {
    const { port } = this.server.address() as AddressInfo;
    return `http://127.0.0.1:${port}/${this.secret}`;
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise(resolve => this.server.close(resolve));
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    if (req.url !== `/${this.secret}` || req.method !== 'GET') {
      res.writeHead(404).end();
      return;
    }
    const [, from, to] = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/) ?? [];
    const start = Number(from ?? 0);
    const end = Math.min(to ? Number(to) : Infinity, this.size - 1);
    if (start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${this.size}` }).end();
      return;
    }
    const body = await this.store.read(this.path, { range: { start, end } });
    if (res.destroyed) {
      body.destroy();
      return;
    }
    res.writeHead(from === undefined ? 200 : 206, {
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      ...(from !== undefined && {
        'Content-Range': `bytes ${start}-${end}/${this.size}`,
      }),
    });
    await pipeline(body, res);
  }
}
