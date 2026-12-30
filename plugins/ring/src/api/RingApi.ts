import { createApiRef } from '@backstage/frontend-plugin-api';
import { RingLinkInfo } from '@beverts312/backstage-plugin-ring-common';

/**
 * Links a Ring account.
 *
 * @public
 */
export interface RingApi {
  /** Whether an account is linked. Needs `ring.event.read`. */
  getLink(): Promise<RingLinkInfo>;

  /**
   * Links the account that Ring sent the user here for, with what is in the URL that Ring
   * opened. Needs `ring.account.manage`.
   */
  claimLink(claim: { nonce: string; time: string }): Promise<RingLinkInfo>;

  /** Forgets the account and its tokens. Needs `ring.account.manage`. */
  unlink(): Promise<void>;
}

/**
 * The API reference for {@link RingApi}.
 *
 * @public
 */
export const ringApiRef = createApiRef<RingApi>({ id: 'plugin.ring.api' });
