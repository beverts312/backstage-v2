import { createReadStream, createWriteStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import type {
  MediaFile,
  MediaRunInfo,
  MediaRunMetadata,
} from '@beverts312/backstage-plugin-media-common';
import { MediaError } from './ffmpeg';

/** Turns an answer that isn't good into an error, and says whether to try again. */
function toError(status: number, body: string): Error {
  let message = `Backstage answered with status ${status}`;
  try {
    message = JSON.parse(body).error.message ?? message;
  } catch {
    // Something in between answered.
  }
  if (status === 401 || status === 403) {
    return new MediaError(
      'Backstage refused the media worker. Its token may be wrong',
    );
  }
  // Those are about what was asked. After the others, it may work the next time.
  return [400, 404, 413, 415, 422].includes(status)
    ? new MediaError(message)
    : new Error(message);
}

/**
 * What the worker can do for one run, through the media backend. It has no access to
 * buckets itself.
 */
export class BackstageRun {
  private readonly url: string;

  constructor(
    backstageUrl: string,
    private readonly token: string,
    run: string,
    private readonly signal: AbortSignal,
  ) {
    this.url = `${backstageUrl}/api/media/runs/${encodeURIComponent(run)}`;
  }

  async getInfo(): Promise<MediaRunInfo> {
    return (await this.fetch('')).json() as Promise<MediaRunInfo>;
  }

  /** Its size, and an ETag that changes when the file does. */
  async head(index: number): Promise<{ size: number; etag: string }> {
    const response = await this.fetch(`/files/${index}`, { method: 'HEAD' });
    return {
      size: Number(response.headers.get('content-length')),
      etag: response.headers.get('etag') ?? '',
    };
  }

  /** Reads all of a file, or a range of it, which includes both ends. */
  async read(
    index: number,
    etag: string,
    range?: { start: number; end: number },
  ): Promise<Readable> {
    const response = await this.fetch(`/files/${index}`, {
      headers: range ? { Range: `bytes=${range.start}-${range.end}` } : {},
    });
    if ((response.headers.get('etag') ?? '') !== etag) {
      await response.body?.cancel();
      throw new MediaError('The file has changed in the meantime');
    }
    if (range && response.status !== 206) {
      await response.body?.cancel();
      throw new Error('Backstage did not give a part of the file');
    }
    return Readable.fromWeb(response.body as ReadableStream);
  }

  async download(index: number, etag: string, path: string): Promise<void> {
    await pipeline(
      await this.read(index, etag),
      createWriteStream(path, { flags: 'wx' }),
      { signal: this.signal },
    );
  }

  /** Adds a file to the asset, or replaces the one that an earlier run made. */
  async upload(
    path: string,
    file: Pick<MediaFile, 'role' | 'mimeType' | 'width' | 'height' | 'codec'>,
  ): Promise<void> {
    const { size } = await stat(path);
    const url = new URL(`${this.url}/outputs/${file.role}`);
    for (const key of ['width', 'height', 'codec'] as const) {
      if (file[key] !== undefined) {
        url.searchParams.set(key, String(file[key]));
      }
    }
    // Not with fetch, which gives up when the answer takes long, as it does for big files.
    const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
    await new Promise<void>((resolve, reject) => {
      const req = send(
        url,
        {
          method: 'PUT',
          signal: this.signal,
          headers: {
            Authorization: `Bearer ${this.token}`,
            'Content-Type': file.mimeType,
            'Content-Length': size,
          },
        },
        res => {
          const chunks: Buffer[] = [];
          res.on('data', chunk => chunks.push(chunk));
          res.on('error', reject);
          res.on('end', () => {
            const status = res.statusCode ?? 0;
            if (status >= 200 && status < 300) {
              resolve();
            } else {
              reject(toError(status, Buffer.concat(chunks).toString('utf8')));
            }
          });
        },
      );
      req.on('error', reject);
      pipeline(createReadStream(path), req).catch(reject);
    });
  }

  async setMetadata(metadata: MediaRunMetadata): Promise<void> {
    await this.fetch('/metadata', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(metadata),
    });
  }

  private async fetch(path: string, init: RequestInit = {}) {
    const response = await fetch(`${this.url}${path}`, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${this.token}` },
      // The token is only for Backstage.
      redirect: 'error',
      signal: this.signal,
    });
    if (!response.ok) {
      throw toError(response.status, await response.text());
    }
    return response;
  }
}
