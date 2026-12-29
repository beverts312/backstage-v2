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
  KasaDevice,
  KasaState,
  KasaStateChange,
  kasaStateControlPermission,
  kasaStateReadPermission,
} from '@beverts312/backstage-plugin-kasa-common';
import { KasaService } from '@beverts312/backstage-plugin-kasa-node';

type AuditorRequest = Parameters<AuditorService['createEvent']>[0]['request'];

export interface KasaDeviceWithState extends KasaDevice {
  state: KasaState;
}

/**
 * What users may do with devices: the Kasa service with permission checks and
 * an audit trail. Everything that acts for a user goes through this.
 *
 * The service itself refuses to switch protected devices.
 */
export class KasaController {
  constructor(
    private readonly options: {
      auditor: AuditorService;
      auth: AuthService;
      kasa: KasaService;
      logger: LoggerService;
      permissions: PermissionsService;
    },
  ) {}

  async list(
    credentials: BackstageCredentials,
  ): Promise<KasaDeviceWithState[]> {
    await this.authorize(credentials, kasaStateReadPermission);
    const { kasa } = this.options;
    const devices = await kasa.listDevices();
    return Promise.all(
      devices.map(async device => ({
        ...device,
        state: await kasa.getState(device.deviceId),
      })),
    );
  }

  async get(
    credentials: BackstageCredentials,
    deviceId: string,
  ): Promise<KasaDeviceWithState> {
    await this.authorize(credentials, kasaStateReadPermission);
    try {
      // First, as this says whether a missing one may still turn up.
      const state = await this.options.kasa.getState(deviceId);
      return { ...(await this.find(deviceId)), state };
    } catch (error) {
      throw this.toPublic(error);
    }
  }

  /**
   * Records an audit event, also if the user may not do this or the device is
   * protected. Only for users: permission checks always allow other services,
   * such as static tokens.
   */
  async change(
    credentials: BackstageCredentials,
    deviceId: string,
    change: KasaStateChange,
    request?: AuditorRequest,
  ): Promise<KasaDeviceWithState> {
    const { auditor, auth, kasa } = this.options;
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
    let device: KasaDevice | undefined;
    let state: KasaState;
    try {
      if (!isUser) {
        throw new NotAllowedError('Only users can control Kasa devices');
      }
      await this.authorize(credentials, kasaStateControlPermission);
      // First, as failing after the change would say that it did not work.
      await kasa.getState(deviceId);
      device = await this.find(deviceId);
      state = await kasa.setState(deviceId, change);
    } catch (error) {
      await event.fail({
        error: error as Error,
        ...(device && { meta: { name: device.name } }),
      });
      throw this.toPublic(error);
    }
    await event.success({ meta: { name: device.name } });
    return { ...device, state };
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
        permission === kasaStateReadPermission
          ? 'You are not allowed to see Kasa devices'
          : 'You are not allowed to control Kasa devices',
      );
    }
  }

  private async find(deviceId: string): Promise<KasaDevice> {
    const devices = await this.options.kasa.listDevices();
    const device = devices.find(d => d.deviceId === deviceId);
    if (!device) {
      throw new NotFoundError(`There is no Kasa device '${deviceId}'`);
    }
    return device;
  }

  /** Logs why, as that has the address, which is not for every user to see. */
  private toPublic(error: unknown): unknown {
    const { name, message } = error as Error;
    if (name !== 'ServiceUnavailableError') {
      return error;
    }
    this.options.logger.warn(message);
    return new ServiceUnavailableError("The Kasa device can't be reached");
  }
}
