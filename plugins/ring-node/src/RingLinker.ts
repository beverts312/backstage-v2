import { AuthenticationError, InputError } from '@backstage/errors';
import { randomUUID } from 'node:crypto';
import { RingConfig } from './config';
import { tooMany, unavailable } from './errors';
import { NOT_RING, RingClient } from './RingClient';
import { RingLink } from './RingLinks';
import { isNonceOf, isSignatureOf } from './signatures';
import { RingService, RingUnclaimedLink, RingWebhook } from './types';
import { parseWebhook } from './webhook';

const INTEGRATION = '/v1/accounts/me/app-integrations';
const MAX_AGE_MS = 600_000;
const COMPLETE_TRIES = 3;
/** Anyone can send codes, and each is a request to Ring. */
const MAX_CODES = 10;
const CODES_WINDOW_MS = 60_000;

const START_AGAIN = 'Add the app in the Ring App Store again.';

/** Links accounts, and checks what Ring sends. */
export class RingLinker {
  /** When the last codes came. */
  private codeTimes: number[] = [];

  constructor(
    private readonly config: RingConfig,
    private readonly client: RingClient,
  ) {}

  async receiveCode({
    clientId,
    code,
  }: Parameters<RingService['receiveCode']>[0]): Promise<RingUnclaimedLink> {
    if (clientId !== this.config.clientId) {
      throw new InputError('The code is for another app');
    }
    this.limitCodes();
    const hardwareId = randomUUID();
    const tokens = await this.client.exchange(code, hardwareId);
    if (!tokens) {
      throw new InputError('Ring does not accept the code');
    }
    const now = Date.now();
    const link = {
      ...tokens,
      hardwareId,
      accountId: '',
      linkedAt: now,
      refreshedAt: now,
    };
    const { data } = await this.client.getJson('/v1/users/me', { as: link });
    if (typeof data?.id !== 'string' || !data.id) {
      throw unavailable(NOT_RING);
    }
    const accountId: string = data.id;
    return {
      accountId,
      sealed: this.client.links.seal({ ...link, accountId }),
    };
  }

  async claimLink({
    nonce,
    time,
    unclaimed,
  }: Parameters<RingService['claimLink']>[0]): Promise<RingUnclaimedLink> {
    const age = /^\d{1,15}$/.test(time) ? Date.now() - Number(time) : NaN;
    if (!(age >= 0 && age <= MAX_AGE_MS)) {
      throw new InputError(
        `This link is older than 10 minutes. ${START_AGAIN}`,
      );
    }
    const { hmacKey } = this.config;
    const claimed = unclaimed.find(({ accountId }) =>
      isNonceOf(accountId, { nonce, time, hmacKey }),
    );
    const link = claimed && this.client.links.open(claimed.sealed);
    if (!link) {
      throw new InputError(
        `Ring sent no account for this link, or it was used already. ${START_AGAIN}`,
      );
    }
    await this.integrate(link, 'POST', { nonce });
    // Ring gives nothing from before this.
    const linkedAt = Date.now();
    await this.complete(link);
    await this.client.links.set({ ...link, linkedAt });
    return claimed;
  }

  async unlink(only?: Parameters<RingService['unlink']>[0]): Promise<boolean> {
    return this.client.links.forget(
      only &&
        (({ accountId, linkedAt }) =>
          accountId === only.accountId && linkedAt <= only.before.getTime()),
    );
  }

  async readWebhook(
    body: Buffer,
    signature: string = '',
  ): Promise<RingWebhook> {
    if (!isSignatureOf(body, { signature, hmacKey: this.config.hmacKey })) {
      throw new AuthenticationError('The signature is not of Ring');
    }
    const { event, ...webhook } = parseWebhook(body);
    const link = event && (await this.client.links.peek());
    return {
      ...webhook,
      ...(link?.accountId === webhook.accountId && { event }),
    };
  }

  private limitCodes() {
    const now = performance.now();
    this.codeTimes = this.codeTimes.filter(
      time => time > now - CODES_WINDOW_MS,
    );
    if (this.codeTimes.length >= MAX_CODES) {
      throw tooMany(this.codeTimes[0] + CODES_WINDOW_MS - now);
    }
    this.codeTimes.push(now);
  }

  /** Without this, the link doesn't work, and the nonce can't be used again. */
  private async complete(link: RingLink) {
    for (let left = COMPLETE_TRIES - 1; ; left--) {
      try {
        await this.integrate(link, 'PATCH', { status: 'completed' });
        return;
      } catch (error) {
        if (!left) {
          throw error;
        }
      }
    }
  }

  private async integrate(link: RingLink, method: string, json: object) {
    const response = await this.client.call(INTEGRATION, {
      method,
      json,
      as: link,
      allow: [400],
    });
    await response.body?.cancel();
    if (!response.ok) {
      throw new InputError(`Ring does not accept this link. ${START_AGAIN}`);
    }
  }
}
