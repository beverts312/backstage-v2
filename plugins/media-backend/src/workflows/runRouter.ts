import {
  AuditorService,
  AuthService,
  HttpAuthService,
  LoggerService,
} from '@backstage/backend-plugin-api';
import {
  InputError,
  NotFoundError,
  ServiceUnavailableError,
} from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  getMediaAssetSpec,
  MEDIA_FILE_ROLES,
  MediaFile,
  MediaFileRole,
  MediaRunInfo,
} from '@beverts312/backstage-plugin-media-common';
import { MediaStoresService } from '@beverts312/backstage-plugin-media-node';
import express from 'express';
import Router from 'express-promise-router';
import { createFileSender } from '../fileSender';
import { MediaWorkflows } from './MediaWorkflows';
import { RunResults } from './RunResults';

/** The one to make others from, which never is one that a workflow made. */
function findSource(type: string, files: MediaFile[]): number | undefined {
  for (const role of ['original', 'mezzanine']) {
    const index = files.findIndex(
      file =>
        file.role === role &&
        file.mimeType.startsWith(`${type}/`) &&
        file.mimeType !== 'image/svg+xml',
    );
    if (index >= 0) {
      return index;
    }
  }
  return undefined;
}

/**
 * Serves `/runs/:run` to workers, which only have access to an asset while a workflow is
 * running for it: they can read its files, and add files and metadata.
 */
export function createRunRouter(options: {
  auditor: AuditorService;
  auth: AuthService;
  catalog: CatalogService;
  httpAuth: HttpAuthService;
  logger: LoggerService;
  results: RunResults;
  runner: MediaWorkflows;
  stores: MediaStoresService;
}): express.Router {
  const { auditor, auth, catalog, httpAuth, logger } = options;
  const { results, runner, stores } = options;
  const router = Router();
  const { hidingDetails, stream } = createFileSender(logger);

  async function findRun(req: express.Request) {
    await httpAuth.credentials(req, { allow: ['service'] });
    let run;
    try {
      run = await runner.findActive(req.params.run);
    } catch (error) {
      logger.error(`Failed to ask Temporal about a run: ${error}`);
      throw new ServiceUnavailableError("Temporal can't be reached right now");
    }
    if (!run) {
      throw new NotFoundError('There is no such run now');
    }
    const entity = await catalog.getEntityByRef(run.assetRef, {
      credentials: await auth.getOwnServiceCredentials(),
    });
    const spec = entity && getMediaAssetSpec(entity);
    if (!spec?.success) {
      throw new NotFoundError('The asset is gone, or has a mistake');
    }
    return { run, entity: entity!, spec: spec.data };
  }

  /** Has the log say what a worker changed. */
  async function audited<T>(
    req: express.Request,
    what: string,
    work: (found: Awaited<ReturnType<typeof findRun>>) => Promise<T>,
  ): Promise<T> {
    const found = await findRun(req);
    const { assetRef, startedBy, workflow } = found.run;
    const event = await auditor.createEvent({
      eventId: 'asset-workflow-result',
      severityLevel: 'medium',
      request: req,
      meta: { asset: assetRef, workflow, startedBy, what },
    });
    try {
      const result = await work(found);
      await event.success();
      return result;
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  }

  router.get('/runs/:run', async (req, res) => {
    const { run, spec } = await findRun(req);
    const { type, duration, files } = spec;
    const source = findSource(type, files);
    // If the store can't be used, reading the file says so.
    const store =
      source === undefined
        ? undefined
        : await stores.store(files[source].store).catch(() => undefined);
    const body: MediaRunInfo = {
      asset: run.assetRef,
      workflow: run.workflow,
      ...{ type, duration, files },
      source,
      sourceFolder: store?.root,
    };
    res.json(body);
  });

  router.get('/runs/:run/files/:index', async (req, res) => {
    const { run, spec } = await findRun(req);
    const { index } = req.params;
    const file = /^\d{1,6}$/.test(index)
      ? spec.files[Number(index)]
      : undefined;
    if (!file) {
      throw new NotFoundError('File not found');
    }
    const label = `file ${index} of ${run.assetRef} in store ${file.store}`;
    const store = await hidingDetails(label, () => stores.store(file.store));
    await stream(req, res, { file, store, label, download: true });
  });

  router.put('/runs/:run/outputs/:role', async (req, res) => {
    const role = req.params.role as MediaFileRole;
    const made = await audited(req, role, async ({ entity, run }) => {
      if (role === 'original' || !MEDIA_FILE_ROLES.includes(role)) {
        throw new InputError(`Files with the role ${role} can't be added`);
      }
      const text = (key: string) => {
        const value = req.query[key];
        return typeof value === 'string' && value.trim()
          ? value.trim()
          : undefined;
      };
      const pixels = (key: string) => {
        const value = text(key);
        if (value !== undefined && !/^[1-9]\d{0,8}$/.test(value)) {
          throw new InputError(`${key}: Must be a whole number above 0`);
        }
        return value === undefined ? undefined : Number(value);
      };
      const mimeType = (req.get('content-type') ?? '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      return results.addFile(
        entity,
        {
          ...{ role, mimeType, label: text('label'), codec: text('codec') },
          ...{ width: pixels('width'), height: pixels('height') },
        },
        req,
        run.startedBy,
      );
    });
    res.json(made);
  });

  router.put('/runs/:run/metadata', express.json(), async (req, res) => {
    await audited(req, 'metadata', async ({ entity, run }) => {
      const { file, duration, capturedAt, metadata } = req.body ?? {};
      if (typeof file?.store !== 'string' || typeof file?.path !== 'string') {
        throw new InputError('file: Must have the store and path of a file');
      }
      // The editor checks all of them, as it does for the whole asset.
      await results.setMetadata(
        entity,
        { file, duration, capturedAt, metadata },
        run.startedBy,
      );
    });
    res.status(204).end();
  });

  return router;
}
