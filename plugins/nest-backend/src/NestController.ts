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
  NestState,
  NestStateChange,
  nestStateControlPermission,
  nestStateReadPermission,
  NestThermostat,
} from '@beverts312/backstage-plugin-nest-common';
import { NestService } from '@beverts312/backstage-plugin-nest-node';

type AuditorRequest = Parameters<AuditorService['createEvent']>[0]['request'];

/** A thermostat, and what it reports. */
export type NestThermostatWithState = NestThermostat & { state: NestState };

/**
 * What users may do with thermostats: the Nest service with permission checks
 * and an audit trail. Everything that acts for a user goes through this.
 */
export class NestController {
  constructor(
    private readonly options: {
      auditor: AuditorService;
      auth: AuthService;
      logger: LoggerService;
      nest: NestService;
      permissions: PermissionsService;
    },
  ) {}

  async list(
    credentials: BackstageCredentials,
  ): Promise<{ configured: boolean; items: NestThermostatWithState[] }> {
    await this.authorize(credentials, nestStateReadPermission);
    const { nest } = this.options;
    try {
      const thermostats = await nest.listDevices();
      const items = await Promise.all(
        thermostats.map(async thermostat => ({
          ...thermostat,
          state: await nest.getState(thermostat.deviceId),
        })),
      );
      return { configured: nest.isConfigured(), items };
    } catch (error) {
      throw this.toPublic(error);
    }
  }

  async get(
    credentials: BackstageCredentials,
    deviceId: string,
  ): Promise<NestThermostatWithState> {
    await this.authorize(credentials, nestStateReadPermission);
    try {
      const thermostat = await this.find(deviceId);
      return {
        ...thermostat,
        state: await this.options.nest.getState(deviceId),
      };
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
    change: NestStateChange,
    request?: AuditorRequest,
  ): Promise<NestThermostatWithState> {
    const { auditor, auth, nest } = this.options;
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
    let thermostat: NestThermostatWithState;
    try {
      if (!isUser) {
        throw new NotAllowedError('Only users can control Nest thermostats');
      }
      await this.authorize(credentials, nestStateControlPermission);
      // First, as failing after the change would say that it did not work.
      const found = await this.find(deviceId);
      thermostat = { ...found, state: await nest.setState(deviceId, change) };
    } catch (error) {
      await event.fail({ error: error as Error });
      throw this.toPublic(error);
    }
    await event.success({ meta: { name: thermostat.name } });
    return thermostat;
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
        permission === nestStateReadPermission
          ? 'You are not allowed to see Nest thermostats'
          : 'You are not allowed to control Nest thermostats',
      );
    }
  }

  private async find(deviceId: string): Promise<NestThermostat> {
    const thermostats = await this.options.nest.listDevices();
    const thermostat = thermostats.find(t => t.deviceId === deviceId);
    if (!thermostat) {
      throw new NotFoundError(`Nest has no thermostat '${deviceId}'`);
    }
    return thermostat;
  }

  /** Logs why Nest can't be used, which is not for every user to see. */
  private toPublic(error: unknown): unknown {
    const { name, message } = error as Error;
    if (name !== 'ServiceUnavailableError') {
      return error;
    }
    this.options.logger.warn(message);
    return new ServiceUnavailableError('Nest is not available');
  }
}
