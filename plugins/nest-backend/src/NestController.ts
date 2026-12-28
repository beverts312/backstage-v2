import {
  AuditorService,
  AuthService,
  BackstageCredentials,
  LoggerService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import {
  InputError,
  NotAllowedError,
  NotFoundError,
  ServiceUnavailableError,
} from '@backstage/errors';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import {
  NestMode,
  NestStateChange,
  nestStateControlPermission,
  nestStateReadPermission,
  NestThermostat,
  NestThermostatList,
  NestThermostatWithState,
} from '@beverts312/backstage-plugin-nest-common';
import { NestService } from '@beverts312/backstage-plugin-nest-node';

type AuditorRequest = Parameters<AuditorService['createEvent']>[0]['request'];

/** A change, or a temperature for a thermostat that only heats or cools. */
export interface NestChangeRequest extends NestStateChange {
  /** What to heat or cool to, whichever the mode does. */
  temperatureCelsius?: number;
}

/** Says whether the temperature is one to heat or to cool to. */
function toStateChange(
  { temperatureCelsius, ...change }: NestChangeRequest,
  name: string,
  current: NestMode | undefined,
): NestStateChange {
  if (temperatureCelsius === undefined) {
    return change;
  }
  switch (change.mode ?? current) {
    case 'heat':
      return { ...change, heatCelsius: temperatureCelsius };
    case 'cool':
      return { ...change, coolCelsius: temperatureCelsius };
    case 'heat-cool':
      throw new InputError(
        `Nest ${name} both heats and cools. Set heat and cool instead of temperature`,
      );
    case 'off':
      throw new InputError(
        `Nest ${name} is off. Set a mode too, to set a temperature`,
      );
    default:
      throw new InputError(
        `The mode of Nest ${name} is not known. Set a mode too, to set a temperature`,
      );
  }
}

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

  async list(credentials: BackstageCredentials): Promise<NestThermostatList> {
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
    change: NestChangeRequest,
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
      const { mode } = await nest.getState(deviceId);
      const stateChange = toStateChange(change, found.name, mode);
      thermostat = {
        ...found,
        state: await nest.setState(deviceId, stateChange),
      };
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
