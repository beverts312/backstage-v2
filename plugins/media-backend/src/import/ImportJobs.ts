import { AuditorService, LoggerService } from '@backstage/backend-plugin-api';
import {
  MediaImportJob,
  MediaImportJobRequest,
} from '@beverts312/backstage-plugin-media-common';
import { ImportJobStore } from './ImportJobStore';
import { MediaImporter } from './MediaImporter';

/** A file on a slow NAS can take longer than this. */
const HEARTBEAT_MS = 30_000;
/** After how long without a heartbeat something else goes on with an import. */
const STALE_MS = 2 * 60_000;
const KEEP_MS = 30 * 24 * 60 * 60_000;

/** Errors with words for users. */
const FOR_USERS = [
  'ConflictError',
  'InputError',
  'NotFoundError',
  'ServiceUnavailableError',
];

/** Imports many files, in the background. Does not check permissions. */
export class ImportJobs {
  private isShutDown = false;

  constructor(
    private readonly options: {
      auditor: AuditorService;
      /** The paths of all files in a bucket that have an asset. */
      getLibrary: (bucket: string) => Promise<Set<string>>;
      importer: Pick<MediaImporter, 'import'>;
      jobs: ImportJobStore;
      logger: LoggerService;
    },
  ) {}

  /** Gives undefined if other imports have all of the files already. */
  async start(
    request: MediaImportJobRequest,
    startedBy: string,
  ): Promise<MediaImportJob | undefined> {
    const job = await this.options.jobs.start(request, startedBy);
    if (job) {
      this.run(job);
    }
    return job;
  }

  /** Goes on with imports whose backend is gone, and deletes old ones. */
  async maintain(): Promise<void> {
    const { jobs, logger } = this.options;
    await jobs.prune(new Date(Date.now() - KEEP_MS));
    for (const job of await jobs.claimStale(new Date(Date.now() - STALE_MS))) {
      logger.info(`Going on with the import ${job.id} from ${job.bucket}`);
      this.run(job, true);
    }
  }

  /** Leaves running imports for the next backend. */
  shutDown() {
    this.isShutDown = true;
  }

  /** Runs on its own. Never rejects. */
  private async run(job: MediaImportJob, isTakenOver = false): Promise<void> {
    const { jobs, logger } = this.options;
    const { id, bucket } = job;
    const timer = setInterval(() => {
      jobs
        .beat(id)
        .catch(error =>
          logger.warn(`Could not update the import ${id}: ${error}`),
        );
    }, HEARTBEAT_MS);
    timer.unref();
    try {
      if (isTakenOver) {
        await this.checkNext(job);
      }
      await this.importFiles(job);
    } catch (error) {
      // Without a heartbeat, it is taken over and tried again.
      logger.error(`The import ${id} from ${bucket} was interrupted: ${error}`);
    } finally {
      clearInterval(timer);
    }
  }

  /** The backend before can have imported a file, and stopped before it saved that. */
  private async checkNext({ id, bucket }: MediaImportJob) {
    const { getLibrary, jobs } = this.options;
    const file = await jobs.next(id);
    if (file && (await getLibrary(bucket)).has(file.path)) {
      await jobs.saveResult(id, file.position, {});
    }
  }

  private async importFiles({ id, bucket, startedBy }: MediaImportJob) {
    const { auditor, importer, jobs, logger } = this.options;
    const { details, relatedTo, sharing, workflows } = await jobs.getOptions(
      id,
    );
    // One by one, so that many files are no burden for the backend.
    while (!this.isShutDown) {
      const file = await jobs.next(id);
      if (!file) {
        return;
      }
      const { path, position, title, capturedAt } = file;
      const event = await auditor.createEvent({
        eventId: 'asset-import',
        severityLevel: 'medium',
        // Without a request, the event does not say who it was.
        meta: { bucket, path, user: startedBy, job: id },
      });
      let result;
      try {
        result = await importer.import(
          {
            ...{ bucket, path, capturedAt, sharing },
            details: { ...details, title },
            relatedTo: [...(file.relatedTo ?? []), ...(relatedTo ?? [])],
          },
          startedBy,
          workflows,
        );
      } catch (error) {
        const { name, message } = error as Error;
        await event.fail({ error: error as Error });
        const isForUsers = FOR_USERS.includes(name);
        if (!isForUsers) {
          logger.error(`Could not import ${path} from ${bucket}: ${message}`);
        }
        await jobs.saveResult(id, position, {
          message: isForUsers ? message : 'Something went wrong. Try it again.',
        });
        continue;
      }
      // First, so that as little as possible can come between.
      await jobs.saveResult(id, position, { entityRef: result.entityRef });
      await event.success({ meta: { asset: result.entityRef } });
    }
  }
}
