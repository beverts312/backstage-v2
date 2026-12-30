import {
  AuditorService,
  AuthService,
  BackstageCredentials,
  LoggerService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { NotAllowedError } from '@backstage/errors';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import {
  RING_AUDIT_EVENTS,
  ringAccountManagePermission,
  RingEvent,
  ringEventReadPermission,
  RingLinkInfo,
} from '@beverts312/backstage-plugin-ring-common';
import { RingService } from '@beverts312/backstage-plugin-ring-node';
import { RingStore, WEBHOOK_MS } from './RingStore';

type AuditorRequest = Parameters<AuditorService['createEvent']>[0]['request'];

/**
 * Links the account and forgets it, with permission checks and an audit trail, and takes
 * in what Ring sends.
 */
export class RingController {
  constructor(
    private readonly options: {
      auditor: AuditorService;
      auth: AuthService;
      logger: LoggerService;
      permissions: PermissionsService;
      ring: RingService;
      store: RingStore;
    },
  ) {}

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
    await this.manage(
      credentials,
      RING_AUDIT_EVENTS.link,
      request,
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
    await this.manage(
      credentials,
      RING_AUDIT_EVENTS.unlink,
      request,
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
  private async manage(
    credentials: BackstageCredentials,
    eventId: string,
    request: AuditorRequest,
    action: () => Promise<void>,
  ): Promise<void> {
    const { auditor, auth } = this.options;
    const event = await auditor.createEvent({
      eventId,
      severityLevel: 'medium',
      request,
    });
    try {
      if (!auth.isPrincipal(credentials, 'user')) {
        throw new NotAllowedError('Only users can manage the Ring account');
      }
      await this.authorize(credentials, ringAccountManagePermission);
      await action();
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
    await event.success();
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
        permission === ringAccountManagePermission
          ? 'You are not allowed to manage the Ring account'
          : 'You are not allowed to see Ring',
      );
    }
  }
}
