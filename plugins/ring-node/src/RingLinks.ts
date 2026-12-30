import { RingLinkStatus } from '@beverts312/backstage-plugin-ring-common';
import { RingLinkError, unavailable } from './errors';
import { Sealer } from './seal';
import { RingLinkStore } from './types';

/** What Ring gives for a code or refresh token. */
export interface RingTokens {
  accessToken: string;
  refreshToken: string;
  /** In ms since 1970. */
  expiresAt: number;
}

/** A Ring account that is linked. */
export interface RingLink extends RingTokens {
  accountId: string;
  /** Ring wants one for each user, that stays the same. */
  hardwareId: string;
  /** In ms since 1970. Nothing from before can be asked for. */
  linkedAt: number;
  refreshedAt: number;
}

const DAY_MS = 24 * 3600_000;
/** Before the access token really expires. */
const MARGIN_MS = 5 * 60_000;

/**
 * Keeps the link in the store, and its tokens fresh. A refresh token works only once, so
 * only one refresh runs at a time, and its result is stored before it is used.
 */
export class RingLinks {
  private readonly sealer: Sealer;
  private store?: RingLinkStore;
  private known?: RingLink;
  private renewing?: Promise<RingLink>;
  /** From a refresh that worked, but couldn't be stored. */
  private unsaved?: { replaces: string; link: RingLink; sealed: string };
  /** The refresh token that Ring said no to. */
  private refused?: string;

  constructor(
    private readonly options: {
      tokenKey: string;
      /** Throws an `expired` `RingLinkError` if Ring says no to the refresh token. */
      refresh: (link: RingLink) => Promise<RingTokens>;
      now?: () => number;
    },
  ) {
    this.sealer = new Sealer(options.tokenKey);
  }

  useStore(store: RingLinkStore) {
    this.store = store;
    this.known = undefined;
  }

  /** @param refusedToken - An access token that Ring doesn't accept, whatever its time. */
  async get(refusedToken?: string): Promise<RingLink> {
    const isGood = (link: RingLink) =>
      link.accessToken !== refusedToken &&
      link.expiresAt - MARGIN_MS > this.now();
    return this.known && isGood(this.known) ? this.known : this.renew(isGood);
  }

  /** Refreshes a link that wasn't for a day, as it is lost after about 30. */
  async keepAlive(): Promise<void> {
    if (this.store && (await this.getStatus()) === 'linked') {
      await this.renew(link => link.refreshedAt + DAY_MS > this.now());
    }
  }

  async getStatus(): Promise<RingLinkStatus> {
    const link = await this.peek();
    if (!link) {
      return 'not-linked';
    }
    return link.refreshToken === this.refused ? 'expired' : 'linked';
  }

  /** What is stored, whether or not Ring still accepts it. */
  async peek(): Promise<RingLink | undefined> {
    const sealed = await this.store?.read();
    return sealed ? this.open(sealed) : undefined;
  }

  /** Replaces the link. */
  async set(link: RingLink): Promise<void> {
    await this.getStore().update(async () => this.seal(link));
    this.reset(link);
  }

  /**
   * Forgets the link, also one that can't be read.
   *
   * @param isThis - Leaves any other link as it is.
   * @returns Whether it is gone.
   */
  async forget(isThis?: (link: RingLink) => boolean): Promise<boolean> {
    let isGone = false;
    await this.getStore().update(async sealed => {
      const link = sealed && this.open(sealed);
      isGone = !isThis || Boolean(link && isThis(link));
      return isGone ? undefined : sealed;
    });
    if (isGone) {
      this.reset();
    }
    return isGone;
  }

  seal(link: RingLink): string {
    return this.sealer.seal(JSON.stringify(link));
  }

  private reset(link?: RingLink) {
    this.known = link;
    this.unsaved = undefined;
    this.refused = undefined;
  }

  private async renew(isGood: (link: RingLink) => boolean): Promise<RingLink> {
    while (this.renewing) {
      // It may be for someone who needed less, such as only a link of today.
      const link = await this.renewing;
      if (isGood(link)) {
        return link;
      }
    }
    this.renewing = this.renewNow(isGood).finally(() => {
      this.renewing = undefined;
    });
    return this.renewing;
  }

  private async renewNow(
    isGood: (link: RingLink) => boolean,
  ): Promise<RingLink> {
    let result: RingLink | undefined;
    try {
      await this.getStore().update(async sealed => {
        if (this.unsaved && this.unsaved.replaces === sealed) {
          result = this.unsaved.link;
          return this.unsaved.sealed;
        }
        this.unsaved = undefined;
        if (!sealed) {
          throw new RingLinkError('not-linked');
        }
        const link = this.open(sealed);
        if (!link) {
          throw new RingLinkError(
            'not-linked',
            'The stored link to Ring can not be read. If ring.tokenKey was changed, link the account again.',
          );
        }
        // Another backend may have refreshed it.
        if (isGood(link)) {
          result = link;
          return sealed;
        }
        if (link.refreshToken === this.refused) {
          throw new RingLinkError('expired');
        }
        const tokens = await this.options.refresh(link).catch(error => {
          if (error instanceof RingLinkError) {
            this.refused = link.refreshToken;
          }
          throw error;
        });
        result = { ...link, ...tokens, refreshedAt: this.now() };
        const next = this.seal(result);
        this.unsaved = { replaces: sealed, link: result, sealed: next };
        return next;
      });
    } catch (error) {
      this.known = undefined;
      throw error;
    }
    this.unsaved = undefined;
    this.known = result!;
    return result!;
  }

  /** Undefined if it was sealed with another key. */
  open(sealed: string): RingLink | undefined {
    const text = this.sealer.open(sealed);
    return text === undefined ? undefined : JSON.parse(text);
  }

  private getStore(): RingLinkStore {
    if (!this.store) {
      throw unavailable('ring-backend, which keeps the link, is not running');
    }
    return this.store;
  }

  private now() {
    return (this.options.now ?? Date.now)();
  }
}
