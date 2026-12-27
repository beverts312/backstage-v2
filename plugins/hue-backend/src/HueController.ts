import {
  AuditorService,
  AuthService,
  BackstageCredentials,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import {
  NotAllowedError,
  NotFoundError,
  ServiceUnavailableError,
} from '@backstage/errors';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import {
  HueResource,
  HueResourceList,
  hueStateControlPermission,
  hueStateReadPermission,
  HueResourceWithState,
  HueStateChange,
  HueTargetRef,
} from '@beverts312/backstage-plugin-hue-common';
import { HueService } from '@beverts312/backstage-plugin-hue-node';

type AuditorRequest = Parameters<AuditorService['createEvent']>[0]['request'];

/**
 * What users may do with lights: the Hue service with permission checks and
 * an audit trail. Everything that acts for a user goes through this.
 */
export class HueController {
  private readonly auditor: AuditorService;
  private readonly auth: AuthService;
  private readonly hue: HueService;
  private readonly permissions: PermissionsService;

  constructor(options: {
    auditor: AuditorService;
    auth: AuthService;
    hue: HueService;
    permissions: PermissionsService;
  }) {
    this.auditor = options.auditor;
    this.auth = options.auth;
    this.hue = options.hue;
    this.permissions = options.permissions;
  }

  /** What is on a bridge that is not connected is left out. */
  async list(credentials: BackstageCredentials): Promise<HueResourceList> {
    await this.authorize(credentials, hueStateReadPermission);
    const items = await Promise.all(
      this.hue.listBridges().map(async ({ name }) => {
        try {
          const resources = await this.hue.listResources(name);
          return await Promise.all(resources.map(r => this.withState(r)));
        } catch (error) {
          if ((error as Error).name === 'ServiceUnavailableError') {
            return [];
          }
          throw error;
        }
      }),
    );
    return {
      // Without the error, which can have addresses on the bridge's network.
      bridges: this.hue
        .listBridges()
        .map(({ name, connection }) => ({ name, connection })),
      items: items.flat(),
    };
  }

  async get(
    credentials: BackstageCredentials,
    target: HueTargetRef,
  ): Promise<HueResourceWithState> {
    await this.authorize(credentials, hueStateReadPermission);
    return this.online(target, () => this.find(target));
  }

  /**
   * Records an audit event, also if the user may not do this. Only for users:
   * permission checks always allow other services, such as static tokens.
   */
  async change(
    credentials: BackstageCredentials,
    target: HueTargetRef,
    change: HueStateChange,
    request?: AuditorRequest,
  ): Promise<HueResourceWithState> {
    const { bridge, resourceId } = target;
    const isUser = this.auth.isPrincipal(credentials, 'user');
    const event = await this.auditor.createEvent({
      eventId: 'state-change',
      severityLevel: 'medium',
      request,
      meta: {
        bridge,
        resourceId,
        change: { ...change },
        // Without a request, the event does not say who it was.
        ...(isUser ? { user: credentials.principal.userEntityRef } : {}),
      },
    });
    try {
      if (!isUser) {
        throw new NotAllowedError('Only users can control Hue lights');
      }
      await this.authorize(credentials, hueStateControlPermission);
      const resource = await this.online(target, async () => {
        const state = await this.hue.setState(target, change);
        return { ...(await this.find(target)), state };
      });
      await event.success({ meta: { name: resource.name } });
      return resource;
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  }

  private async authorize(
    credentials: BackstageCredentials,
    permission: BasicPermission,
  ) {
    const [decision] = await this.permissions.authorize([{ permission }], {
      credentials,
    });
    if (decision.result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError(
        permission === hueStateReadPermission
          ? 'You are not allowed to see Hue lights'
          : 'You are not allowed to control Hue lights',
      );
    }
  }

  private async find({
    bridge,
    resourceId,
  }: HueTargetRef): Promise<HueResourceWithState> {
    const resources = await this.hue.listResources(bridge);
    const resource = resources.find(r => r.resourceId === resourceId);
    if (!resource) {
      throw new NotFoundError(
        `Hue bridge '${bridge}' has nothing with ID '${resourceId}'`,
      );
    }
    return this.withState(resource);
  }

  private async withState(
    resource: HueResource,
  ): Promise<HueResourceWithState> {
    return resource.capabilities
      ? { ...resource, state: await this.hue.getState(resource) }
      : resource;
  }

  /** Leaves out why a bridge is offline; the service logs that. */
  private async online<T>(
    { bridge }: HueTargetRef,
    action: () => Promise<T>,
  ): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if ((error as Error).name === 'ServiceUnavailableError') {
        throw new ServiceUnavailableError(`Hue bridge '${bridge}' is offline`);
      }
      throw error;
    }
  }
}
