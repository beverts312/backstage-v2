import {
  AuditorService,
  AuthService,
  BackstageCredentials,
  LoggerService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import {
  RING_AUDIT_EVENTS,
  ringAccountManagePermission,
  RingDevice,
  RingEvent,
  RingEventKind,
  ringEventReadPermission,
  RingHistoryPage,
  RingLinkInfo,
  ringMediaReadPermission,
  RingSnapshotResult,
} from '@beverts312/backstage-plugin-ring-common';
import { RingService } from '@beverts312/backstage-plugin-ring-node';
import { JsonObject } from '@backstage/types';
import { RingHistory } from './RingHistory';
import { RingStore, WEBHOOK_MS } from './RingStore';

const REFUSALS = new Map<BasicPermission, string>([
  [
    ringAccountManagePermission,
    'You are not allowed to manage the Ring account',
  ],
  [ringMediaReadPermission, 'You are not allowed to see snapshots'],
]);

type AuditorRequest = Parameters<AuditorService['createEvent']>[0]['request'];

/**
 * What users can do, with permission checks and an audit trail, and what Ring sends.
 */
export class RingController {
  private readonly history: RingHistory;

  constructor(
    private readonly options: {
      auditor: AuditorService;
      auth: AuthService;
      logger: LoggerService;
      permissions: PermissionsService;
      ring: RingService;
      store: RingStore;
    },
  ) {
    this.history = new RingHistory(options);
  }

  async listDevices(credentials: BackstageCredentials): Promise<RingDevice[]> {
    await this.authorize(credentials, ringEventReadPermission);
    const devices = await this.options.ring.listDevices();
    return devices.sort((a, b) => a.name.localeCompare(b.name));
  }

  async listEvents(
    credentials: BackstageCredentials,
    filter: { deviceId?: string; kind?: RingEventKind; cursor?: string },
  ): Promise<RingHistoryPage> {
    await this.authorize(credentials, ringEventReadPermission);
    const { deviceId, ...rest } = filter;
    const ids = deviceId
      ? [await this.checkDevice(deviceId)]
      : (await this.options.ring.listDevices()).map(device => device.deviceId);
    return this.history.list(ids, rest);
  }

  /** Has no image if Ring has none, as with a new camera. */
  async getSnapshot(
    credentials: BackstageCredentials,
    { deviceId, at }: { deviceId: string; at?: string },
    request?: AuditorRequest,
  ): Promise<RingSnapshotResult> {
    return this.audited(
      credentials,
      {
        eventId: RING_AUDIT_EVENTS.snapshot,
        permission: ringMediaReadPermission,
        request,
        meta: { deviceId, ...(at && { at }) },
      },
      async () => {
        const time = at === undefined ? undefined : new Date(at);
        if (time && !(time.getTime() <= Date.now())) {
          throw new InputError('at must be a time in the past');
        }
        await this.checkDevice(deviceId);
        try {
          const { contentType, data, takenAt } =
            await this.options.ring.getSnapshot(deviceId, { at: time });
          return {
            image: {
              contentType,
              data: data.toString('base64'),
              ...(takenAt && { takenAt: takenAt.toISOString() }),
            },
          };
        } catch (error) {
          if ((error as Error).name === NotFoundError.name) {
            return {};
          }
          throw error;
        }
      },
    );
  }

  /** IDs are part of the URLs at Ring, so only those that Ring gave are used. */
  private async checkDevice(deviceId: string): Promise<string> {
    const devices = await this.options.ring.listDevices();
    if (!devices.some(device => device.deviceId === deviceId)) {
      throw new NotFoundError('The Ring account does not have this device');
    }
    return deviceId;
  }

  async getLink(credentials: BackstageCredentials): Promise<RingLinkInfo> {
    await this.authorize(credentials, ringEventReadPermission);
    return { status: await this.options.ring.getLinkStatus() };
  }

  /** Links the account that Ring sent the user here for. */
  async claimLink(
    credentials: BackstageCredentials,
    { nonce, time }: { nonce: string; time: string },
    request?: AuditorRequest,
  ): Promise<RingLinkInfo> {
    const { ring, store } = this.options;
    await this.audited(
      credentials,
      {
        eventId: RING_AUDIT_EVENTS.link,
        permission: ringAccountManagePermission,
        request,
      },
      async () => {
        const unclaimed = await store.listUnclaimed();
        const { accountId } = await ring.claimLink({ nonce, time, unclaimed });
        await store.deleteUnclaimed({ accountId });
        // Those of an account that was linked before.
        await store.deleteDetections();
      },
    );
    ring.publish({ type: 'link' });
    return { status: await ring.getLinkStatus() };
  }

  async unlink(
    credentials: BackstageCredentials,
    request?: AuditorRequest,
  ): Promise<void> {
    const { ring, store } = this.options;
    await this.audited(
      credentials,
      {
        eventId: RING_AUDIT_EVENTS.unlink,
        permission: ringAccountManagePermission,
        request,
      },
      async () => {
        await ring.unlink();
        await store.deleteUnclaimed();
        await store.deleteDetections();
      },
    );
    ring.publish({ type: 'link' });
  }

  /** From Ring, so without a user. Does nothing until an admin claims it. */
  async receiveCode(request: { clientId: string; code: string }) {
    const { logger, ring, store } = this.options;
    try {
      await store.addUnclaimed(await ring.receiveCode(request));
    } catch (error) {
      logger.warn(
        `Ring sent a code that did not work: ${(error as Error).message}`,
      );
      throw error;
    }
    logger.info('Ring sent an account. An admin can link it for 10 minutes');
  }

  /**
   * From Ring, so without a user. Fails if it should be sent again.
   *
   * @returns What to publish.
   */
  async receiveWebhook(
    body: Buffer,
    signature: string | undefined,
  ): Promise<RingEvent | undefined> {
    const { auditor, ring, store } = this.options;
    const { accountId, at, event, isUnlink, requestId } =
      await ring.readWebhook(body, signature);
    if (isUnlink) {
      // It can come late, when the account was linked again.
      await store.deleteUnclaimed({ accountId, before: at });
      if (!(await ring.unlink({ accountId, before: at }))) {
        return undefined;
      }
      await store.deleteDetections();
      const audit = await auditor.createEvent({
        eventId: RING_AUDIT_EVENTS.unlink,
        severityLevel: 'medium',
        meta: { by: 'ring' },
      });
      await audit.success();
      return { type: 'link' };
    }
    // Later than that, it is not known whether this is a repeat.
    const isOld = at.getTime() < Date.now() - WEBHOOK_MS;
    return event && !isOld && (await store.addWebhook(requestId, event))
      ? event
      : undefined;
  }

  /**
   * Records an audit event, also if the user may not do this. Only for users: permission
   * checks always allow other services, such as static tokens.
   */
  private async audited<T>(
    credentials: BackstageCredentials,
    what: {
      eventId: string;
      permission: BasicPermission;
      request?: AuditorRequest;
      meta?: JsonObject;
    },
    action: () => Promise<T>,
  ): Promise<T> {
    const { auditor, auth } = this.options;
    const { eventId, permission, request, meta } = what;
    const event = await auditor.createEvent({
      eventId,
      severityLevel: 'medium',
      request,
      ...(meta && { meta }),
    });
    let result: T;
    try {
      if (!auth.isPrincipal(credentials, 'user')) {
        throw new NotAllowedError('Only users can do this');
      }
      await this.authorize(credentials, permission);
      result = await action();
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
    await event.success();
    return result;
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
        REFUSALS.get(permission) ?? 'You are not allowed to see Ring',
      );
    }
  }
}
