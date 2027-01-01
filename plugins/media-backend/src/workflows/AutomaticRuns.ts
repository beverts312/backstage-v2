import {
  AuditorService,
  AuthService,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { Entity } from '@backstage/catalog-model';
import { ConflictError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { MediaStoresService } from '@beverts312/backstage-plugin-media-node';
import { getAutomatic, matches, MediaWorkflow } from './config';
import { MediaWorkflows } from './MediaWorkflows';
import { PendingRun, PendingRunStore } from './PendingRunStore';

/** For how long to try to start one. */
const TRY_MS = 24 * 60 * 60_000;
/** How many assets to ask the catalog for at once. */
const BATCH = 100;

/**
 * Runs the automatic workflows on imported assets. They are saved first, and start once the
 * catalog has the asset, as workers need it from there.
 */
export class AutomaticRuns {
  /** Those that the log has already. */
  private readonly unknown = new Set<string>();

  constructor(
    private readonly options: {
      auditor: AuditorService;
      auth: AuthService;
      catalog: CatalogService;
      logger: LoggerService;
      pending: PendingRunStore;
      runner: MediaWorkflows;
      stores: MediaStoresService;
      workflows: MediaWorkflow[];
    },
  ) {}

  /** The IDs of those that run on files of a bucket or file system, by its entity ref. */
  async getIds(bucket: string): Promise<string[]> {
    const { logger, stores, workflows } = this.options;
    const settings = await stores.getSettings(bucket);
    for (const id of Object.keys(settings.workflows)) {
      const key = `${bucket} ${id}`;
      if (!workflows.some(one => one.id === id) && !this.unknown.has(key)) {
        this.unknown.add(key);
        logger.warn(
          `spec.media.workflows.${id} of ${bucket} does nothing, as there is no such workflow, or it is turned off`,
        );
      }
    }
    return getAutomatic(workflows, settings).map(({ id }) => id);
  }

  /**
   * Saves what to run on a new asset of a file in a bucket or file system. Never rejects, as
   * the asset is there anyway.
   *
   * @param chosen - The IDs of those that the user wants too. Check first that they may.
   */
  async add(
    assetRef: string,
    bucket: string,
    user: string,
    chosen: readonly string[] = [],
  ): Promise<void> {
    const { logger, pending } = this.options;
    try {
      const createdAt = new Date();
      const automatic = await this.getIds(bucket);
      await pending.add(
        [...new Set([...automatic, ...chosen])].map(workflow => ({
          ...{ assetRef, workflow, startedBy: user, createdAt },
          isChosen: !automatic.includes(workflow),
        })),
      );
    } catch (error) {
      logger.error(
        `No workflows will run on ${assetRef}, as that could not be saved: ${error}`,
      );
    }
  }

  /** Starts those that can start now. Only one backend may do this at a time. */
  async startPending(signal?: AbortSignal): Promise<void> {
    const { logger, pending } = this.options;
    const runs = await pending.list();
    const refs = [...new Set(runs.map(({ assetRef }) => assetRef))];
    /** Those of Temporal that didn't answer, so the rest there waits too. */
    const down = new Set<string>();
    for (let i = 0; i < refs.length; i += BATCH) {
      const batch = refs.slice(i, i + BATCH);
      const entities = await this.getEntities(batch);
      for (const run of runs.filter(one => batch.includes(one.assetRef))) {
        if (signal?.aborted) {
          return;
        }
        const problem = await this.tryStart(
          run,
          entities?.get(run.assetRef),
          entities !== undefined,
          down,
        );
        if (problem === undefined) {
          await pending.remove(run);
        } else if (Date.now() - run.createdAt.getTime() > TRY_MS) {
          logger.warn(
            `Gave up on starting ${run.workflow} for ${run.assetRef}: ${problem}`,
          );
          await pending.remove(run);
        }
      }
    }
  }

  /** @returns Why to try again later. Undefined if there is nothing left to do. */
  private async tryStart(
    { assetRef, workflow: id, startedBy, createdAt, isChosen }: PendingRun,
    entity: Entity | undefined,
    isCatalogUp: boolean,
    down: Set<string>,
  ): Promise<string | undefined> {
    const { auditor, logger, runner, workflows } = this.options;
    const workflow = workflows.find(one => one.id === id);
    if (!workflow) {
      return undefined; // It was turned off in the meantime.
    }
    if (!entity) {
      return isCatalogUp
        ? "the catalog doesn't have the asset"
        : "the catalog can't be reached";
    }
    if (!matches(workflow, entity)) {
      return undefined;
    }
    const { namespace } = workflow;
    const unavailable = `Temporal can't be reached for the namespace ${namespace}`;
    if (down.has(namespace)) {
      return unavailable;
    }
    try {
      // First, as a start that fails stays in the history. It also finds a run that was
      // started just before Backstage stopped.
      const last = await runner.getRun(workflow, assetRef);
      if (last && (!last.finishedAt || new Date(last.startedAt) >= createdAt)) {
        return undefined;
      }
    } catch (error) {
      logger.warn(
        `Failed to ask Temporal about ${id} of ${assetRef}: ${error}`,
      );
      down.add(namespace);
      return unavailable;
    }
    const event = await auditor.createEvent({
      eventId: 'asset-workflow-start',
      severityLevel: 'medium',
      meta: {
        asset: assetRef,
        workflow: id,
        user: startedBy,
        automatic: !isChosen,
      },
    });
    try {
      const run = await runner.start(workflow, assetRef, startedBy);
      if (run) {
        await event.success({ meta: { run: run.temporalId } });
      } else {
        await event.fail({ error: new ConflictError('It is running already') });
      }
      return undefined;
    } catch (error) {
      await event.fail({ error: error as Error });
      logger.warn(`Failed to start ${id} for ${assetRef}: ${error}`);
      down.add(namespace);
      return unavailable;
    }
  }

  /** Those that the catalog has, or undefined if it can't be reached. */
  private async getEntities(
    entityRefs: string[],
  ): Promise<Map<string, Entity> | undefined> {
    const { auth, catalog, logger } = this.options;
    try {
      const { items } = await catalog.getEntitiesByRefs(
        { entityRefs },
        { credentials: await auth.getOwnServiceCredentials() },
      );
      return new Map(
        entityRefs.flatMap((ref, i): Array<[string, Entity]> => {
          const entity = items[i];
          return entity ? [[ref, entity]] : [];
        }),
      );
    } catch (error) {
      logger.warn(`Could not ask the catalog for new assets: ${error}`);
      return undefined;
    }
  }
}
