import {
  AuditorService,
  AuthService,
  BackstageCredentials,
  BackstageUserPrincipal,
  LoggerService,
  PermissionsService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import {
  ConflictError,
  InputError,
  NotAllowedError,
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
import { findAsset } from '../asset';
import { MediaEditor } from '../edit/MediaEditor';
import { isFor, MediaWorkflow } from './config';
import { MediaWorkflows } from './MediaWorkflows';

type AuditorRequest = Parameters<AuditorService['createEvent']>[0]['request'];

export interface AssetName {
  namespace: string;
  name: string;
}

/**
 * What users may do with the workflows of an asset: Temporal with access checks and an
 * audit trail. Everything that acts for a user goes through this.
 */
export class AssetWorkflows {
  constructor(
    private readonly options: {
      auditor: AuditorService;
      auth: AuthService;
      catalog: CatalogService;
      editor: MediaEditor;
      logger: LoggerService;
      permissions: PermissionsService;
      userInfo: UserInfoService;
      workflows: MediaWorkflow[];
      /** Undefined if there is no cluster in `temporal.connections`. */
      runner?: MediaWorkflows;
    },
  ) {}

  /** Whether there is a Temporal cluster to run them. */
  get isAvailable(): boolean {
    return this.options.runner !== undefined;
  }

  /** The workflows that the user may run on an asset, and how the last runs went. */
  async list(
    credentials: BackstageCredentials,
    asset: AssetName,
  ): Promise<MediaWorkflowList> {
    const { logger, runner } = this.options;
    const { ref, workflows } = await this.find(this.toUser(credentials), asset);
    const failures = new Set<string>();
    const list = await Promise.all(
      workflows.map(async (workflow): Promise<MediaWorkflowInfo> => {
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
    return {
      workflows: list,
      ...(failures.size > 0 && { isUnavailable: true }),
    };
  }

  /** Records an audit event, also if the user may not do this. */
  async start(
    credentials: BackstageCredentials,
    asset: AssetName,
    id: string,
    request?: AuditorRequest,
  ): Promise<MediaWorkflowInfo> {
    const { auditor, auth } = this.options;
    const event = await auditor.createEvent({
      eventId: 'asset-workflow-start',
      severityLevel: 'medium',
      request,
      meta: {
        asset: stringifyEntityRef({ kind: MEDIA_ASSET_KIND, ...asset }),
        workflow: id,
        // Without a request, the event does not say who it was.
        ...(!request &&
          auth.isPrincipal(credentials, 'user') && {
            user: credentials.principal.userEntityRef,
          }),
      },
    });
    try {
      const { info, temporalId } = await this.tryStart(credentials, asset, id);
      await event.success({ meta: { run: temporalId } });
      return info;
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  }

  private async tryStart(
    credentials: BackstageCredentials,
    asset: AssetName,
    id: string,
  ): Promise<{ info: MediaWorkflowInfo; temporalId: string }> {
    const { editor, logger, runner } = this.options;
    const user = this.toUser(credentials);
    const { entity, ref, workflows } = await this.find(user, asset);
    const workflow = workflows.find(one => one.id === id);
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
      run = await runner!.start(workflow, ref, user.principal.userEntityRef);
    } catch (error) {
      logger.error(`Failed to start ${id} for ${ref}: ${error}`);
      throw new ServiceUnavailableError(
        "It can't be started right now. Try again later.",
      );
    }
    if (!run) {
      throw new ConflictError('This is running for the asset already');
    }
    const { title, description } = workflow;
    return {
      info: {
        ...{ id, title, description },
        run: { state: 'waiting', startedAt: run.startedAt.toISOString() },
      },
      temporalId: run.temporalId,
    };
  }

  /** Permission checks always allow other services, such as static tokens. */
  private toUser(
    credentials: BackstageCredentials,
  ): BackstageCredentials<BackstageUserPrincipal> {
    if (!this.options.auth.isPrincipal(credentials, 'user')) {
      throw new NotAllowedError('Only users can run workflows on assets');
    }
    return credentials;
  }

  /** An asset, and the workflows that someone may run on it. */
  private async find(
    credentials: BackstageCredentials<BackstageUserPrincipal>,
    asset: AssetName,
  ): Promise<{ entity: Entity; ref: string; workflows: MediaWorkflow[] }> {
    const { runner, userInfo, workflows } = this.options;
    const { can, entity, ref } = await findAsset(
      this.options,
      credentials,
      asset,
      [mediaAssetUpdatePermission],
    );
    if (!can[0] || !runner) {
      return { entity, ref, workflows: [] };
    }
    const { ownershipEntityRefs } = await userInfo.getUserInfo(credentials);
    return {
      entity,
      ref,
      workflows: workflows.filter(workflow =>
        isFor(workflow, entity, ownershipEntityRefs),
      ),
    };
  }
}
