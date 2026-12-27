import {
  AuditorService,
  AuthService,
  BackstageCredentials,
  LoggerService,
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
  GoveeLight,
  GoveeLightList,
  GoveeLightWithState,
  GoveeState,
  GoveeStateChange,
  goveeStateControlPermission,
  goveeStateReadPermission,
} from '@beverts312/backstage-plugin-govee-common';
import { GoveeService } from '@beverts312/backstage-plugin-govee-node';

type AuditorRequest = Parameters<AuditorService['createEvent']>[0]['request'];

/**
 * What users may do with lights: the Govee service with permission checks and
 * an audit trail. Everything that acts for a user goes through this.
 */
export class GoveeController {
  constructor(
    private readonly options: {
      auditor: AuditorService;
      auth: AuthService;
      govee: GoveeService;
      logger: LoggerService;
      permissions: PermissionsService;
    },
  ) {}

  /** Leaves out a state that Govee does not give, but not the light. */
  async list(credentials: BackstageCredentials): Promise<GoveeLightList> {
    await this.authorize(credentials, goveeStateReadPermission);
    const { govee, logger } = this.options;
    try {
      const lights = await govee.listLights();
      const reasons = new Set<string>();
      const items = await Promise.all(
        lights.map(async (light): Promise<GoveeLightWithState> => {
          let state: GoveeState;
          try {
            state = await govee.getState(light.deviceId);
          } catch (error) {
            reasons.add((error as Error).message);
            return light;
          }
          return { ...light, state };
        }),
      );
      reasons.forEach(reason =>
        logger.warn(`Listed Govee lights without their state: ${reason}`),
      );
      return { configured: govee.isConfigured(), items };
    } catch (error) {
      throw this.toPublic(error);
    }
  }

  async get(
    credentials: BackstageCredentials,
    deviceId: string,
  ): Promise<GoveeLightWithState> {
    await this.authorize(credentials, goveeStateReadPermission);
    try {
      const light = await this.find(deviceId);
      return { ...light, state: await this.options.govee.getState(deviceId) };
    } catch (error) {
      throw this.toPublic(error);
    }
  }

  /**
   * Records an audit event, also if the user may not do this. Only for users:
   * permission checks always allow other services, such as static tokens.
   */
  async change(
    credentials: BackstageCredentials,
    deviceId: string,
    change: GoveeStateChange,
    request?: AuditorRequest,
  ): Promise<GoveeLightWithState> {
    const { auditor, auth, govee } = this.options;
    const isUser = auth.isPrincipal(credentials, 'user');
    const event = await auditor.createEvent({
      eventId: 'state-change',
      severityLevel: 'medium',
      request,
      meta: {
        deviceId,
        change: { ...change },
        // Without a request, the event does not say who it was.
        ...(isUser ? { user: credentials.principal.userEntityRef } : {}),
      },
    });
    let light: GoveeLightWithState;
    try {
      if (!isUser) {
        throw new NotAllowedError('Only users can control Govee lights');
      }
      await this.authorize(credentials, goveeStateControlPermission);
      // First, as failing after the change would say that it did not work.
      const found = await this.find(deviceId);
      light = { ...found, state: await govee.setState(deviceId, change) };
    } catch (error) {
      await event.fail({ error: error as Error });
      throw this.toPublic(error);
    }
    await event.success({ meta: { name: light.name } });
    return light;
  }

  private async authorize(
    credentials: BackstageCredentials,
    permission: BasicPermission,
  ) {
    const [decision] = await this.options.permissions.authorize(
      [{ permission }],
      { credentials },
    );
    if (decision.result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError(
        permission === goveeStateReadPermission
          ? 'You are not allowed to see Govee lights'
          : 'You are not allowed to control Govee lights',
      );
    }
  }

  private async find(deviceId: string): Promise<GoveeLight> {
    const lights = await this.options.govee.listLights();
    const light = lights.find(l => l.deviceId === deviceId);
    if (!light) {
      throw new NotFoundError(`Govee has no light '${deviceId}'`);
    }
    return light;
  }

  /** Logs why Govee can't be used, which is not for every user to see. */
  private toPublic(error: unknown): unknown {
    const { name, message } = error as Error;
    if (name !== 'ServiceUnavailableError') {
      return error;
    }
    this.options.logger.warn(message);
    return new ServiceUnavailableError('Govee is not available');
  }
}
