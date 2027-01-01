import { AuditorService, UserInfoService } from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  MediaImportInfo,
  parseMediaImportFields,
} from '@beverts312/backstage-plugin-media-common';
import { isUsableKey } from '@beverts312/backstage-plugin-storage-common';
import express from 'express';
import Router from 'express-promise-router';
import { checkAdmins } from '../checkAdmins';
import { AutomaticRuns } from '../workflows/AutomaticRuns';
import { isAllowed, MediaWorkflow } from '../workflows/config';
import { ImportAccess } from './access';
import { MediaImporter } from './MediaImporter';

/**
 * Serves `/imports` to those who may import files, and may read any file in a bucket:
 * `GET` says what to know about a bucket first, and `POST` makes an asset of a file.
 */
export function createImportRouter(options: {
  access: ImportAccess;
  auditor: AuditorService;
  /** Undefined if there is no Temporal. */
  automaticRuns?: AutomaticRuns;
  catalog: CatalogService;
  importer: MediaImporter;
  userInfo: UserInfoService;
  /** Those that can run. Empty if there is no Temporal. */
  workflows: MediaWorkflow[];
}): express.Router {
  const { access, auditor, automaticRuns, catalog, importer } = options;
  const { userInfo, workflows } = options;
  const router = Router();

  router.get('/imports', async (req, res) => {
    const credentials = await access.authorize(req);
    const bucket = await access.findBucket(req.query.bucket, credentials);
    const info = await importer.getInfo(bucket);
    const { ownershipEntityRefs } = await userInfo.getUserInfo(credentials);
    const automatic = (await automaticRuns?.getIds(bucket)) ?? [];
    const offered = workflows.flatMap(workflow => {
      const { id, title, description, types } = workflow;
      const isAutomatic = automatic.includes(id);
      // Those that are automatic run whoever it is, so everyone may know.
      return types && (isAutomatic || isAllowed(workflow, ownershipEntityRefs))
        ? [
            {
              id,
              title,
              description,
              types,
              ...(isAutomatic && { isAutomatic }),
            },
          ]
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
      const credentials = await access.authorize(req);
      const bucket = await access.findBucket(wanted, credentials);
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
      const result = await importer.import(
        {
          bucket,
          path,
          details: parsed.data.details!,
          relatedTo: parsed.data.relatedTo,
          sharing: parsed.data.sharing!,
          capturedAt: parsed.data.capturedAt,
        },
        credentials.principal.userEntityRef,
      );
      await event.success({ meta: { asset: result.entityRef } });
      res.status(201).json(result);
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  });

  return router;
}
