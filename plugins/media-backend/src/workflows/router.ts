import {
  AuditorService,
  BackstageCredentials,
  BackstageUserPrincipal,
  HttpAuthService,
  LoggerService,
  PermissionsService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import {
  ConflictError,
  InputError,
  NotFoundError,
  ServiceUnavailableError,
} from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  MEDIA_ASSET_KIND,
  mediaAssetUpdatePermission,
  MediaWorkflowInfo,
  MediaWorkflowList,
} from '@beverts312/backstage-plugin-media-common';
import express from 'express';
import Router from 'express-promise-router';
import { createAssetFinder } from '../asset';
import { MediaEditor } from '../edit/MediaEditor';
import { isFor, MediaWorkflow } from './config';
import { MediaWorkflows } from './MediaWorkflows';

/**
 * Serves `/workflows/:namespace/:name` to editors of an asset: `GET` gives the workflows
 * that they may run on it, and `POST /workflows/:namespace/:name/:workflow` starts one.
 */
export function createWorkflowRouter(options: {
  auditor: AuditorService;
  catalog: CatalogService;
  editor: MediaEditor;
  httpAuth: HttpAuthService;
  logger: LoggerService;
  permissions: PermissionsService;
  userInfo: UserInfoService;
  workflows: MediaWorkflow[];
  /** Undefined if there is no cluster in `temporal.connections`. */
  runner?: MediaWorkflows;
}): express.Router {
  const { auditor, editor, logger, runner, userInfo, workflows } = options;
  const router = Router();
  const find = createAssetFinder(options);

  /** The workflows that someone may run on an asset. */
  async function findWorkflows(
    entity: Entity,
    canEdit: boolean,
    credentials: BackstageCredentials<BackstageUserPrincipal>,
  ) {
    if (!canEdit || !runner) {
      return [];
    }
    const { ownershipEntityRefs } = await userInfo.getUserInfo(credentials);
    return workflows.filter(workflow =>
      isFor(workflow, entity, ownershipEntityRefs),
    );
  }

  router.get('/workflows/:namespace/:name', async (req, res) => {
    const { can, credentials, entity, ref } = await find(req, [
      mediaAssetUpdatePermission,
    ]);
    const found = await findWorkflows(entity, can[0], credentials);
    const failures = new Set<string>();
    const list = await Promise.all(
      found.map(async (workflow): Promise<MediaWorkflowInfo> => {
        const { id, title, description } = workflow;
        try {
          const run = await runner!.getRun(workflow, ref);
          return { id, title, description, run };
        } catch (error) {
          logger.warn(`Failed to ask Temporal about ${id} of ${ref}: ${error}`);
          failures.add(id);
          return { id, title, description };
        }
      }),
    );
    const body: MediaWorkflowList = {
      workflows: list,
      ...(failures.size > 0 && { isUnavailable: true }),
    };
    res.set('Cache-Control', 'no-store').json(body);
  });

  router.post('/workflows/:namespace/:name/:workflow', async (req, res) => {
    const { namespace, name, workflow: id } = req.params;
    const event = await auditor.createEvent({
      eventId: 'asset-workflow-start',
      severityLevel: 'medium',
      request: req,
      meta: {
        asset: stringifyEntityRef({ kind: MEDIA_ASSET_KIND, namespace, name }),
        workflow: id,
      },
    });
    try {
      const { can, credentials, entity, ref } = await find(req, [
        mediaAssetUpdatePermission,
      ]);
      const found = await findWorkflows(entity, can[0], credentials);
      const workflow = found.find(one => one.id === id);
      if (!workflow) {
        // The same if there is none, so that nobody learns what others can do.
        throw new NotFoundError(
          'There is no such workflow that you can run on this asset',
        );
      }
      if (workflow.needsYaml) {
        const info = await editor.get(entity);
        if (!info.isEditable) {
          throw new InputError(
            info.problem ??
              `Backstage can't change this asset. Its YAML is in ${info.source}`,
          );
        }
      }
      let run;
      try {
        run = await runner!.start(
          workflow,
          ref,
          credentials.principal.userEntityRef,
        );
      } catch (error) {
        logger.error(`Failed to start ${id} for ${ref}: ${error}`);
        throw new ServiceUnavailableError(
          "It can't be started right now. Try again later.",
        );
      }
      if (!run) {
        throw new ConflictError('This is running for the asset already');
      }
      await event.success({ meta: { run: run.temporalId } });
      const { title, description } = workflow;
      const body: MediaWorkflowInfo = {
        ...{ id, title, description },
        run: { state: 'waiting', startedAt: run.startedAt.toISOString() },
      };
      res.status(202).json(body);
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  });

  return router;
}
