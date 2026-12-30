import {
  AuditorService,
  HttpAuthService,
  PermissionsService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import {
  KubernetesValidatorFunctions,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  mediaAssetImportPermission,
  MediaImportInfo,
  parseMediaImportFields,
} from '@beverts312/backstage-plugin-media-common';
import {
  isUsableKey,
  storageObjectReadPermission,
} from '@beverts312/backstage-plugin-storage-common';
import express from 'express';
import Router from 'express-promise-router';
import { checkAdmins } from '../checkAdmins';
import { isAllowed, MediaWorkflow } from '../workflows/config';
import { MediaImporter } from './MediaImporter';

/**
 * Serves `/imports` to those who may import files, and may read any file in a bucket:
 * `GET` says what to know about a bucket first, and `POST` makes an asset of a file.
 */
export function createImportRouter(options: {
  auditor: AuditorService;
  catalog: CatalogService;
  httpAuth: HttpAuthService;
  importer: MediaImporter;
  permissions: PermissionsService;
  userInfo: UserInfoService;
  /** Those that can run. Empty if there is no Temporal. */
  workflows: MediaWorkflow[];
}): express.Router {
  const { auditor, catalog, httpAuth, importer, permissions } = options;
  const { userInfo, workflows } = options;
  const router = Router();

  async function authorize(req: express.Request) {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const decisions = await permissions.authorize(
      [
        { permission: mediaAssetImportPermission },
        // Who can see the asset can see the file, so they have to be able to already.
        { permission: storageObjectReadPermission },
      ],
      { credentials },
    );
    if (decisions.some(({ result }) => result !== AuthorizeResult.ALLOW)) {
      throw new NotAllowedError(
        `Needs the permissions ${mediaAssetImportPermission.name} and ${storageObjectReadPermission.name}`,
      );
    }
    return credentials;
  }

  /** Finds a bucket or file system as the user who asks for it, and gives its full entity ref. */
  async function findBucket(
    value: unknown,
    credentials: Awaited<ReturnType<typeof authorize>>,
  ): Promise<string> {
    let ref;
    try {
      ref = parseEntityRef(value as string);
    } catch {
      throw new InputError(
        'bucket: Must be the entity ref of a bucket or file system',
      );
    }
    const isBucket =
      ref.kind.toLowerCase() === 'resource' &&
      KubernetesValidatorFunctions.isValidObjectName(ref.name) &&
      KubernetesValidatorFunctions.isValidNamespace(
        ref.namespace.toLowerCase(),
      );
    const bucket = stringifyEntityRef(ref);
    if (!isBucket || !(await catalog.getEntityByRef(bucket, { credentials }))) {
      throw new NotFoundError(
        'There is no such bucket or file system in the catalog',
      );
    }
    return bucket;
  }

  router.get('/imports', async (req, res) => {
    const credentials = await authorize(req);
    const bucket = await findBucket(req.query.bucket, credentials);
    const info = await importer.getInfo(bucket);
    const { ownershipEntityRefs } = await userInfo.getUserInfo(credentials);
    const offered = workflows.flatMap(workflow => {
      const { id, title, description, types } = workflow;
      return types && isAllowed(workflow, ownershipEntityRefs)
        ? [{ id, title, description, types }]
        : [];
    });
    const body: MediaImportInfo = {
      ...info,
      ...(offered.length > 0 && { workflows: offered }),
    };
    res.json(body);
  });

  router.post('/imports', express.json(), async (req, res) => {
    const {
      bucket: wanted,
      path,
      details,
      relatedTo,
      sharing,
      capturedAt,
    } = req.body ?? {};
    const event = await auditor.createEvent({
      eventId: 'asset-import',
      severityLevel: 'medium',
      request: req,
      meta: { bucket: String(wanted), path: String(path) },
    });
    try {
      const credentials = await authorize(req);
      const bucket = await findBucket(wanted, credentials);
      if (typeof path !== 'string' || !isUsableKey(path)) {
        throw new InputError('path: Must be a file in the bucket');
      }
      if (!details || !sharing) {
        throw new InputError('Must have details and sharing');
      }
      const parsed = parseMediaImportFields({
        details,
        relatedTo,
        sharing,
        capturedAt,
      });
      if (!parsed.success) {
        throw new InputError(
          parsed.problems
            .map(problem => `${problem.path}: ${problem.message}`)
            .join('; '),
        );
      }
      await checkAdmins(catalog, parsed.data.sharing!, credentials);
      const result = await importer.import({
        bucket,
        path,
        details: parsed.data.details!,
        relatedTo: parsed.data.relatedTo,
        sharing: parsed.data.sharing!,
        capturedAt: parsed.data.capturedAt,
      });
      await event.success({ meta: { asset: result.entityRef } });
      res.status(201).json(result);
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  });

  return router;
}
