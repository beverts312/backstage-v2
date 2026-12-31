import {
  HttpAuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { Entity } from '@backstage/catalog-model';
import { InputError, NotAllowedError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  mediaAssetUpdatePermission,
  MediaWorkflowRunEntry,
  MediaWorkflowRunList,
} from '@beverts312/backstage-plugin-media-common';
import { temporalWorkflowReadPermission } from '@beverts312/backstage-plugin-temporal-common';
import express from 'express';
import Router from 'express-promise-router';
import { createAssetFinder } from '../asset';
import { MediaWorkflow } from './config';
import { MediaWorkflows } from './MediaWorkflows';
import { Run } from './RunStore';

/** How many runs to look at, before those that the user may not see are left out. */
const MAX_SEARCHED = 5000;
/**
 * How many runs to check access for at once. The permission backend refuses requests over
 * 100 kB, which a few hundred assets are.
 */
const BATCH = 100;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 1000;

function limitOf(req: express.Request): number {
  const limit = Number(req.query.limit ?? DEFAULT_LIMIT);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new InputError(
      `limit: Must be a whole number from 1 to ${MAX_LIMIT}`,
    );
  }
  return limit;
}

/**
 * Serves `GET /workflow-runs`: the latest runs for all assets that the user may edit, as
 * only editors see the workflows of an asset. `GET /workflow-runs/:namespace/:name` has
 * those of one asset.
 */
export function createRunListRouter(options: {
  catalog: CatalogService;
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  workflows: MediaWorkflow[];
  /** Undefined if there is no cluster in `temporal.connections`. */
  runner?: MediaWorkflows;
}): express.Router {
  const { catalog, httpAuth, permissions, runner, workflows } = options;
  const titles = new Map(workflows.map(({ id, title }) => [id, title]));
  const router = Router();
  const find = createAssetFinder(options);

  /** What users get to know about runs. Leaves out those that nobody knows about. */
  async function describe(
    listed: Run[],
    canSeeTemporal: boolean,
    titleOf: (assetRef: string) => string | undefined,
  ): Promise<MediaWorkflowRunList> {
    const { outcomes, isUnavailable } = await runner!.getOutcomes(listed);
    const runs = listed.flatMap((run): MediaWorkflowRunEntry[] => {
      const outcome = outcomes.get(run.id);
      if (!outcome) {
        return [];
      }
      const { runId, ...rest } = outcome;
      const { assetRef, namespace, startedBy, temporalId, workflow } = run;
      return [
        {
          ...rest,
          // Not that of the run here, which lets a worker change the asset.
          id: runId,
          asset: assetRef,
          assetTitle: titleOf(assetRef),
          workflowTitle: titles.get(workflow) ?? workflow,
          startedBy,
          ...(canSeeTemporal && {
            temporal: { namespace, workflowId: temporalId, runId },
          }),
        },
      ];
    });
    return { runs, ...(isUnavailable && { isUnavailable }) };
  }

  router.get('/workflow-runs', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const limit = limitOf(req);
    const send = (body: MediaWorkflowRunList) =>
      res.set('Cache-Control', 'no-store').json(body);
    if (!runner) {
      send({ runs: [], isOff: true });
      return;
    }

    const [started, [temporalDecision]] = await Promise.all([
      runner.listStarted({ limit: MAX_SEARCHED }),
      permissions.authorize([{ permission: temporalWorkflowReadPermission }], {
        credentials,
      }),
    ]);
    // By ref, with undefined for those that the user may not edit or see.
    const assets = new Map<string, Entity | undefined>();
    const visible: Run[] = [];
    // One more, to know whether there are others.
    for (let i = 0; i < started.length && visible.length <= limit; i += BATCH) {
      const batch = started.slice(i, i + BATCH);
      const refs = [...new Set(batch.map(({ assetRef }) => assetRef))].filter(
        ref => !assets.has(ref),
      );
      if (refs.length) {
        const [{ items }, decisions] = await Promise.all([
          catalog.getEntitiesByRefs(
            { entityRefs: refs, fields: ['kind', 'metadata'] },
            { credentials },
          ),
          permissions.authorize(
            refs.map(resourceRef => ({
              permission: mediaAssetUpdatePermission,
              resourceRef,
            })),
            { credentials },
          ),
        ]);
        refs.forEach((ref, index) =>
          assets.set(
            ref,
            decisions[index].result === AuthorizeResult.ALLOW
              ? items[index]
              : undefined,
          ),
        );
      }
      visible.push(...batch.filter(({ assetRef }) => assets.get(assetRef)));
    }

    send({
      ...(await describe(
        visible.slice(0, limit),
        temporalDecision.result === AuthorizeResult.ALLOW,
        ref => assets.get(ref)?.metadata.title,
      )),
      ...((visible.length > limit || started.length === MAX_SEARCHED) && {
        hasMore: true,
      }),
    });
  });

  router.get('/workflow-runs/:namespace/:name', async (req, res) => {
    const { can, credentials, entity, ref } = await find(req, [
      mediaAssetUpdatePermission,
    ]);
    if (!can[0]) {
      throw new NotAllowedError('Only editors of the asset can do this');
    }
    const limit = limitOf(req);
    const send = (body: MediaWorkflowRunList) =>
      res.set('Cache-Control', 'no-store').json(body);
    if (!runner) {
      send({ runs: [], isOff: true });
      return;
    }
    const [started, [temporalDecision]] = await Promise.all([
      // One more, to know whether there are others.
      runner.listStarted({ limit: limit + 1, assetRef: ref }),
      permissions.authorize([{ permission: temporalWorkflowReadPermission }], {
        credentials,
      }),
    ]);
    send({
      ...(await describe(
        started.slice(0, limit),
        temporalDecision.result === AuthorizeResult.ALLOW,
        () => entity.metadata.title,
      )),
      ...(started.length > limit && { hasMore: true }),
    });
  });

  return router;
}
