import { HttpAuthService, LoggerService } from '@backstage/backend-plugin-api';
import {
  KubernetesValidatorFunctions,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  MEDIA_ASSET_KIND,
  getMediaAssetSpec,
} from '@beverts312/backstage-plugin-media-common';
import { MediaStoresService } from '@beverts312/backstage-plugin-media-node';
import express from 'express';
import Router from 'express-promise-router';
import { createFileSender } from './fileSender';
import { canShow, fileNameOf, mustStream } from './headers';
import { spec as openApiSpec } from './openapi';

export interface RouterOptions {
  catalog: CatalogService;
  httpAuth: HttpAuthService;
  logger: LoggerService;
  stores: MediaStoresService;
  /** How long a signed URL works, in seconds. */
  signedUrlTtl: number;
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

  const { hidingDetails, stream } = createFileSender(logger);

  router.get('/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });

  // Express answers HEAD with this too.
  router.get('/assets/:namespace/:name/files/:index', async (req, res) => {
    const { file, label } = await findFile(req);
    const store = await hidingDetails(label, () => stores.store(file.store));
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
