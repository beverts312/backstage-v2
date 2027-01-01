import { AuditorService, UserInfoService } from '@backstage/backend-plugin-api';
import { ConflictError, InputError, NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  MediaImportJob,
  MediaImportJobFile,
  MediaImportJobFileList,
  MediaImportJobList,
  parseMediaImportJob,
} from '@beverts312/backstage-plugin-media-common';
import { isUsableKey } from '@beverts312/backstage-plugin-storage-common';
import express from 'express';
import Router from 'express-promise-router';
import { checkAdmins } from '../checkAdmins';
import { isAllowed, MediaWorkflow } from '../workflows/config';
import { ImportAccess } from './access';
import { ImportJobs } from './ImportJobs';
import { ImportJobStore } from './ImportJobStore';
import { MediaImporter } from './MediaImporter';

const MAX_LISTED = 100;
const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 1000;
/** Enough for the most files that an import can have, with long paths. */
const MAX_BODY = '5mb';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const STATES = ['pending', 'imported', 'failed', 'skipped'];

function readNumber(
  req: express.Request,
  name: string,
  min: number,
  max: number,
): number | undefined {
  const text = req.query[name];
  if (text === undefined) {
    return undefined;
  }
  const value = typeof text === 'string' && text ? Number(text) : NaN;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new InputError(
      `${name}: Must be a whole number from ${min} to ${max}`,
    );
  }
  return value;
}

/**
 * Serves `/import-jobs` to those who may import files: imports of many files, which run in
 * the background. People only see their own.
 */
export function createImportJobRouter(options: {
  access: ImportAccess;
  auditor: AuditorService;
  catalog: CatalogService;
  importer: MediaImporter;
  importJobs: ImportJobs;
  jobs: ImportJobStore;
  userInfo: UserInfoService;
  /** Those that can run. Empty if there is no Temporal. */
  workflows: MediaWorkflow[];
}): express.Router {
  const { access, auditor, catalog, importer, importJobs, jobs } = options;
  const { userInfo, workflows } = options;
  const router = Router();

  async function findJob(req: express.Request): Promise<MediaImportJob> {
    const credentials = await access.authorize(req);
    const { id } = req.params;
    const job = UUID.test(id) ? await jobs.get(id) : undefined;
    if (job?.startedBy !== credentials.principal.userEntityRef) {
      throw new NotFoundError('There is no such import');
    }
    return job;
  }

  router.post(
    '/import-jobs',
    express.json({ limit: MAX_BODY }),
    async (req, res) => {
      const { bucket: wanted, files } = req.body ?? {};
      const event = await auditor.createEvent({
        eventId: 'asset-import-job',
        severityLevel: 'medium',
        request: req,
        meta: {
          bucket: String(wanted),
          files: Array.isArray(files) ? files.length : 0,
        },
      });
      try {
        const credentials = await access.authorize(req);
        const bucket = await access.findBucket(wanted, credentials);
        const parsed = parseMediaImportJob(req.body);
        if (!parsed.success) {
          throw new InputError(
            parsed.problems
              .slice(0, 5)
              .map(problem => `${problem.path}: ${problem.message}`)
              .join('; '),
          );
        }
        const { data } = parsed;
        if (!data.files.every(({ path }) => isUsableKey(path))) {
          throw new InputError('files: Must be files in the bucket');
        }
        if (
          new Set(data.files.map(({ path }) => path)).size < data.files.length
        ) {
          throw new InputError('files: Must have each file only once');
        }
        // Says why, if nothing could be imported.
        const { isPublic } = await importer.getInfo(bucket);
        if (isPublic && data.sharing.access?.readers) {
          throw new InputError(
            'The bucket is public, so the assets have to be for everyone',
          );
        }
        await checkAdmins(catalog, data.sharing, credentials);
        if (data.workflows?.length) {
          const { ownershipEntityRefs } = await userInfo.getUserInfo(
            credentials,
          );
          const allowed = workflows
            .filter(one => one.types && isAllowed(one, ownershipEntityRefs))
            .map(({ id }) => id);
          if (!data.workflows.every(id => allowed.includes(id))) {
            throw new InputError(
              'workflows: Must be ones that you can run on new assets',
            );
          }
        }
        const job = await importJobs.start(
          { ...data, bucket },
          credentials.principal.userEntityRef,
        );
        if (!job) {
          throw new ConflictError('These files are being imported already');
        }
        await event.success({ meta: { job: job.id } });
        res.status(201).json(job);
      } catch (error) {
        await event.fail({ error: error as Error });
        throw error;
      }
    },
  );

  router.get('/import-jobs', async (req, res) => {
    const credentials = await access.authorize(req);
    const body: MediaImportJobList = {
      jobs: await jobs.list(credentials.principal.userEntityRef, MAX_LISTED),
    };
    res.set('Cache-Control', 'no-store').json(body);
  });

  router.get('/import-jobs/:id', async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await findJob(req));
  });

  router.get('/import-jobs/:id/files', async (req, res) => {
    const { id } = await findJob(req);
    const limit = readNumber(req, 'limit', 1, MAX_LIMIT) ?? DEFAULT_LIMIT;
    const after = readNumber(req, 'after', 0, 1_000_000);
    const state = req.query.state as MediaImportJobFile['state'] | undefined;
    if (state !== undefined && !STATES.includes(state)) {
      throw new InputError(`state: Must be ${STATES.join(', ')}`);
    }
    // One more, to know whether there are others.
    const rows = await jobs.listFiles(id, { after, limit: limit + 1, state });
    const page = rows.slice(0, limit);
    const body: MediaImportJobFileList = {
      files: page.map(({ position: _, ...file }) => file),
      ...(rows.length > limit && { nextAfter: page[limit - 1].position }),
    };
    res.set('Cache-Control', 'no-store').json(body);
  });

  router.post('/import-jobs/:id/stop', async (req, res) => {
    const { id } = await findJob(req);
    await jobs.stop(id);
    res.json(await jobs.get(id));
  });

  return router;
}
