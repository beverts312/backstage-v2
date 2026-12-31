import { LoggerService } from '@backstage/backend-plugin-api';
import { NotFoundError } from '@backstage/errors';
import { S3Config, S3Service } from '@beverts312/backstage-plugin-s3-node';
import express from 'express';
import Router from 'express-promise-router';
import parseRange from 'range-parser';
import {
  attachmentDisposition,
  contentSecurityPolicy,
  contentTypeOf,
} from './headers';
import { spec as openApiSpec } from './openapi';

export interface RouterOptions {
  s3: S3Service;
  config: S3Config;
  logger: LoggerService;
}

/** Cache-Control when neither the bucket nor the object sets one. */
const DEFAULT_CACHE_CONTROL = {
  authenticated: 'private, no-cache',
  public: 'public, max-age=300',
};

function isFreshIfRange(
  value: string,
  etag: string,
  lastModified: Date,
): boolean {
  if (value === etag) {
    return true;
  }
  const date = Date.parse(value);
  return (
    !Number.isNaN(date) &&
    date === Math.floor(lastModified.getTime() / 1000) * 1000
  );
}

/**
 * Serves `GET` and `HEAD /buckets/:bucket/objects/<key>` for the buckets
 * whose `http` setting is not `none`, with `ETag`, `Last-Modified`, 304 and
 * `Range` support. Who may call it is decided by the auth policies that the
 * plugin adds for each bucket.
 */
export function createRouter(options: RouterOptions): express.Router {
  const { s3, config, logger } = options;
  const router = Router();
  const served = new Map(
    config.buckets.filter(b => b.http !== 'none').map(b => [b.name, b]),
  );

  router.get('/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });

  router.get(
    ['/buckets/:bucket/objects', '/buckets/:bucket/objects/*'],
    async (req, res) => {
      // A bucket that is not served looks the same as one that is not there.
      const settings = served.get(req.params.bucket);
      if (!settings) {
        throw new NotFoundError('Bucket not found');
      }
      let key = (req.params as Record<string, string>)[0] ?? '';
      if (key === '' || key.endsWith('/')) {
        if (!settings.indexDocument) {
          throw new NotFoundError('Object not found');
        }
        key += settings.indexDocument;
      }

      const bucket = s3.bucket(settings.name);
      const info = await bucket.head(key);
      if (!info) {
        throw new NotFoundError('Object not found');
      }

      const etag = `"${info.etag}"`;
      res.set('ETag', etag);
      res.set('Last-Modified', info.updated.toUTCString());
      if (req.fresh) {
        res.status(304).end();
        return;
      }

      const contentType = contentTypeOf(info, key);
      const headers: Record<string, string> = {
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Cache-Control':
          settings.cacheControl ??
          info.cacheControl ??
          DEFAULT_CACHE_CONTROL[settings.http as 'authenticated' | 'public'],
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': contentSecurityPolicy({
          contentType,
          frameAncestors: config.frameAncestors,
          sandboxActiveContent: config.sandboxActiveContent,
        }),
      };
      if (req.query.download !== undefined) {
        headers['Content-Disposition'] = attachmentDisposition(key);
      }

      let status = 200;
      let range: { start: number; end: number } | undefined;
      const rangeHeader = req.headers.range;
      const ifRange = req.headers['if-range'] as string | undefined;
      if (
        rangeHeader &&
        info.size > 0 &&
        (!ifRange || isFreshIfRange(ifRange, etag, info.updated))
      ) {
        const parsed = parseRange(info.size, rangeHeader, { combine: true });
        if (parsed === -1) {
          res.status(416).set('Content-Range', `bytes */${info.size}`).end();
          return;
        }
        // Only a single byte range is served; anything else gets the whole object.
        if (
          Array.isArray(parsed) &&
          parsed.type === 'bytes' &&
          parsed.length === 1
        ) {
          range = parsed[0];
          status = 206;
          headers[
            'Content-Range'
          ] = `bytes ${range.start}-${range.end}/${info.size}`;
        }
      }
      headers['Content-Length'] = String(
        range ? range.end - range.start + 1 : info.size,
      );

      if (req.method === 'HEAD') {
        res.status(status).set(headers).end();
        return;
      }

      let stream;
      try {
        stream = await bucket.read(key, range ? { range } : undefined);
      } catch (error) {
        // The object may have gone since the head request.
        res.removeHeader('ETag');
        res.removeHeader('Last-Modified');
        throw error;
      }
      stream.on('error', error => {
        if (!res.headersSent) {
          // Nothing has been sent yet, so answer with an error instead.
          for (const name of Object.keys(headers)) {
            res.removeHeader(name);
          }
          if (error instanceof NotFoundError) {
            res.status(404).json({ error: { message: 'Object not found' } });
            return;
          }
          logger.error(`Failed to read ${settings.name}/${key}: ${error}`);
          res.status(500).json({ error: { message: 'Failed to read object' } });
          return;
        }
        logger.warn(`Failed while streaming ${settings.name}/${key}: ${error}`);
        res.destroy();
      });
      res.on('close', () => stream.destroy());
      res.status(status).set(headers);
      stream.pipe(res);
    },
  );

  return router;
}
