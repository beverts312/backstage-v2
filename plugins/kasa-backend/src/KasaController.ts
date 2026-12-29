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
  KasaStateChange,
  kasaStateControlPermission,
  kasaStateReadPermission,
} from '@beverts312/backstage-plugin-kasa-common';
import { KasaService } from '@beverts312/backstage-plugin-kasa-node';

type AuditorRequest = Parameters<AuditorService['createEvent']>[0]['request'];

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

  async list(credentials: BackstageCredentials): Promise<KasaDevice[]> {
    await this.authorize(credentials, kasaStateReadPermission);
    return this.options.kasa.listDevices();
  }

  async get(
    credentials: BackstageCredentials,
    entityRef: string,
  ): Promise<KasaDevice> {
    await this.authorize(credentials, kasaStateReadPermission);
    const device = this.find(entityRef);
    if (!device) {
      throw new NotFoundError(`There is no Kasa device '${entityRef}'`);
    }
    return device;
  }

  /**
   * Records an audit event, also if the user may not do this or the device is
   * protected. Only for users: permission checks always allow other services,
   * such as static tokens.
   */
  async change(
    credentials: BackstageCredentials,
    entityRef: string,
    change: KasaStateChange,
    request?: AuditorRequest,
  ): Promise<KasaDevice> {
    const { auditor, auth, kasa } = this.options;
    const isUser = auth.isPrincipal(credentials, 'user');
    const event = await auditor.createEvent({
      eventId: 'state-change',
      severityLevel: 'medium',
      request,
      meta: {
        entityRef,
        change: { ...change },
        // Without a request, the event does not say who it was.
        ...(isUser ? { user: credentials.principal.userEntityRef } : {}),
      },
    });
    let device: KasaDevice;
    try {
      if (!isUser) {
        throw new NotAllowedError('Only users can control Kasa devices');
      }
      await this.authorize(credentials, kasaStateControlPermission);
      device = await kasa.setState(entityRef, change);
    } catch (error) {
      await event.fail({ error: error as Error });
      throw this.toPublic(error);
    }
    await event.success();
    return device;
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

  private find(entityRef: string): KasaDevice | undefined {
    return this.options.kasa
      .listDevices()
      .find(device => device.entityRef === entityRef);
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
