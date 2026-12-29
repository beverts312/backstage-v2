import { HttpAuthService, LoggerService } from '@backstage/backend-plugin-api';
import {
  KubernetesValidatorFunctions,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { NotFoundError, ServiceUnavailableError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  MEDIA_ASSET_KIND,
  MediaFile,
  getMediaAssetSpec,
} from '@beverts312/backstage-plugin-media-common';
import {
  MediaStore,
  MediaStoresService,
} from '@beverts312/backstage-plugin-media-node';
import express from 'express';
import Router from 'express-promise-router';
import parseRange from 'range-parser';
import { pipeline } from 'stream/promises';
import { canShow, fileNameOf, mustStream, streamHeaders } from './headers';

export interface RouterOptions {
  catalog: CatalogService;
  httpAuth: HttpAuthService;
  logger: LoggerService;
  stores: MediaStoresService;
  /** How long a signed URL works, in seconds. */
  signedUrlTtl: number;
}

/** What to log of an error. Its message could have a path, bucket or key. */
function kindOf(error: unknown): string {
  const { name, code } = (error ?? {}) as { name?: string; code?: unknown };
  return [name ?? 'Error', typeof code === 'string' ? `(${code})` : '']
    .join(' ')
    .trim();
}

function isFreshIfRange(value: string, etag: string, updated: Date): boolean {
  return (
    value === etag ||
    Date.parse(value) === Math.floor(updated.getTime() / 1000) * 1000
  );
}

/**
 * Serves `GET` and `HEAD /assets/:namespace/:name/files/:index` to whoever may see
 * the asset in the catalog. A file in a bucket gets a redirect to a signed URL, and
 * the others are streamed.
 */
export function createRouter(options: RouterOptions): express.Router {
  const { catalog, httpAuth, logger, stores, signedUrlTtl } = options;
  const router = Router();

  /** Finds a file, as the user who asks for it. */
  async function findFile(req: express.Request) {
    const credentials = await httpAuth.credentials(req, {
      allow: ['user'],
      // The cookie, as <video> and <img> can't send a token.
      allowLimitedAccess: true,
    });
    const { namespace, name, index } = req.params;
    const isRef =
      KubernetesValidatorFunctions.isValidNamespace(namespace.toLowerCase()) &&
      KubernetesValidatorFunctions.isValidObjectName(name);
    const ref = stringifyEntityRef({ kind: MEDIA_ASSET_KIND, namespace, name });
    const entity = isRef
      ? await catalog.getEntityByRef(ref, { credentials })
      : undefined;
    const spec = entity && getMediaAssetSpec(entity);
    if (!spec) {
      // The same for one that isn't there and one that they may not see.
      throw new NotFoundError('Media asset not found');
    }
    const file =
      spec.success && /^\d{1,6}$/.test(index)
        ? spec.data.files[Number(index)]
        : undefined;
    if (!file) {
      throw new NotFoundError('File not found');
    }
    return { file, label: `file ${index} of ${ref} in store ${file.store}` };
  }

  /** Turns errors into ones that don't say where the file is. */
  async function hidingDetails<T>(label: string, work: () => Promise<T>) {
    try {
      return await work();
    } catch (error) {
      logger.warn(`Failed to read ${label}: ${kindOf(error)}`);
      if ((error as Error)?.name === 'NotFoundError') {
        throw new NotFoundError('File not found');
      }
      throw new ServiceUnavailableError('The file cannot be read right now');
    }
  }

  async function stream(
    req: express.Request,
    res: express.Response,
    details: {
      file: MediaFile;
      store: MediaStore;
      label: string;
      download: boolean;
    },
  ) {
    const { file, store, label, download } = details;
    const info = await hidingDetails(label, () => store.head(file.path));
    if (!info) {
      logger.warn(`Missing: ${label}`);
      throw new NotFoundError('File not found');
    }
    const { size, updated } = info;
    const etag = `"${info.etag}"`;
    const headers: Record<string, string> = {
      ...streamHeaders(file, download),
      ETag: etag,
      'Last-Modified': updated.toUTCString(),
    };

    // `req.fresh` looks at these.
    res.set({ ETag: etag, 'Last-Modified': headers['Last-Modified'] });
    if (req.fresh) {
      res.status(304).set('Cache-Control', headers['Cache-Control']).end();
      return;
    }

    let range: { start: number; end: number } | undefined;
    const ifRange = req.get('if-range');
    if (
      req.headers.range &&
      size > 0 &&
      (!ifRange || isFreshIfRange(ifRange, etag, updated))
    ) {
      const ranges = parseRange(size, req.headers.range, { combine: true });
      if (ranges === -1) {
        res.status(416).set('Content-Range', `bytes */${size}`).end();
        return;
      }
      // Several ranges, or ones that make no sense, get the whole file.
      if (ranges !== -2 && ranges.type === 'bytes' && ranges.length === 1) {
        range = { start: ranges[0].start, end: ranges[0].end };
        headers['Content-Range'] = `bytes ${range.start}-${range.end}/${size}`;
      }
    }
    headers['Content-Length'] = String(
      range ? range.end - range.start + 1 : size,
    );
    const status = range ? 206 : 200;
    if (req.method === 'HEAD') {
      res.status(status).set(headers).end();
      return;
    }

    let body;
    try {
      body = await hidingDetails(label, () =>
        store.read(file.path, range ? { range } : undefined),
      );
    } catch (error) {
      res.removeHeader('ETag');
      res.removeHeader('Last-Modified');
      throw error;
    }
    if (res.destroyed) {
      // Cancelled in the meantime. In Node 24, `pipeline` leaves the read open then.
      body.destroy();
      return;
    }
    res.status(status).set(headers);
    try {
      // Each end stops the other, so a cancelled request stops the read.
      await pipeline(body, res);
    } catch (error) {
      if (
        (error as NodeJS.ErrnoException).code !== 'ERR_STREAM_PREMATURE_CLOSE'
      ) {
        logger.warn(`Stopped while reading ${label}: ${kindOf(error)}`);
      }
    }
  }

  // Express answers HEAD with this too.
  router.get('/assets/:namespace/:name/files/:index', async (req, res) => {
    const { file, label } = await findFile(req);
    const store = await hidingDetails(label, async () =>
      stores.store(file.store),
    );
    const download = req.query.download !== undefined || !canShow(file);

    // A signed URL is only for GET.
    if (store.signedReadUrl && !mustStream(file) && req.method === 'GET') {
      const url = await hidingDetails(label, () =>
        store.signedReadUrl!(file.path, {
          expiresIn: signedUrlTtl,
          contentType: file.mimeType,
          ...(download ? { download: fileNameOf(file) } : {}),
        }),
      );
      res
        .status(302)
        .set({
          Location: url,
          // It stops working, and access is checked again for a new one.
          'Cache-Control': 'no-store',
          // The bucket needn't know about Backstage.
          'Referrer-Policy': 'no-referrer',
        })
        .end();
      return;
    }
    await stream(req, res, { file, store, label, download });
  });

  return router;
}
