import {
  HttpAuthService,
  LoggerService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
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
import { MediaWorkflow } from './config';
import { MediaWorkflows, RunOutcome } from './MediaWorkflows';

/** How many runs to look at, before those that the user may not see are left out. */
const MAX_SEARCHED = 1000;
const MAX_LISTED = 100;

/**
 * Serves `GET /workflow-runs`: the latest runs for all assets that the user may edit, as
 * only editors see the workflows of an asset.
 */
export function createRunListRouter(options: {
  catalog: CatalogService;
  httpAuth: HttpAuthService;
  logger: LoggerService;
  permissions: PermissionsService;
  workflows: MediaWorkflow[];
  /** Undefined if there is no cluster in `temporal.connections`. */
  runner?: MediaWorkflows;
}): express.Router {
  const { catalog, httpAuth, logger, permissions, runner, workflows } = options;
  const titles = new Map(workflows.map(({ id, title }) => [id, title]));
  const router = Router();

  router.get('/workflow-runs', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const send = (body: MediaWorkflowRunList) =>
      res.set('Cache-Control', 'no-store').json(body);
    if (!runner) {
      send({ runs: [], isOff: true });
      return;
    }

    const started = await runner.listStarted(MAX_SEARCHED);
    const refs = [...new Set(started.map(({ assetRef }) => assetRef))];
    if (!refs.length) {
      send({ runs: [] });
      return;
    }
    const [{ items }, decisions, [temporalDecision]] = await Promise.all([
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
      permissions.authorize([{ permission: temporalWorkflowReadPermission }], {
        credentials,
      }),
    ]);
    const assets = new Map(
      refs.flatMap((ref, index) => {
        const entity = items[index];
        return entity && decisions[index].result === AuthorizeResult.ALLOW
          ? [[ref, entity] as const]
          : [];
      }),
    );
    const visible = started.filter(({ assetRef }) => assets.has(assetRef));
    const listed = visible.slice(0, MAX_LISTED);

    const failures = new Set<string>();
    const outcomes = new Map<string, RunOutcome>();
    await Promise.all(
      [...new Set(listed.map(({ namespace }) => namespace))].map(
        async namespace => {
          try {
            const found = await runner.getOutcomes(
              namespace,
              listed.filter(run => run.namespace === namespace),
            );
            found.forEach((outcome, id) => outcomes.set(id, outcome));
          } catch (error) {
            logger.warn(
              `Failed to ask Temporal about media runs in ${namespace}: ${error}`,
            );
            failures.add(namespace);
          }
        },
      ),
    );

    const canSeeTemporal = temporalDecision.result === AuthorizeResult.ALLOW;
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
          assetTitle: assets.get(assetRef)?.metadata.title,
          workflowTitle: titles.get(workflow) ?? workflow,
          startedBy,
          ...(canSeeTemporal && {
            temporal: { namespace, workflowId: temporalId, runId },
          }),
        },
      ];
    });
    send({
      runs,
      ...((visible.length > MAX_LISTED || started.length === MAX_SEARCHED) && {
        hasMore: true,
      }),
      ...(failures.size > 0 && { isUnavailable: true }),
    });
  });

  return router;
}
