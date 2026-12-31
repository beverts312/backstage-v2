import { TokenBucketLimit } from './TokenBucket';

/** How often Govee is asked for something. Tests use shorter times. */
export interface GoveeLimits {
  /** Of commands to one light. */
  light: TokenBucketLimit;
  /** Of commands to all lights together. */
  account: TokenBucketLimit;
  /** How long the list of lights is kept. */
  lightsMs: number;
  /** The least time that a state is kept. */
  stateMs: number;
  /** The most requests for states in a day, however many lights there are. */
  statesPerDay: number;
  requestTimeoutMs: number;
  /** The first wait after a 429 that does not say how long; it doubles. */
  retryMs: number;
  /**
   * When a request would wait longer than this in all, it is an error instead. The
   * smart home backend gives up after 10 seconds, without saying that it was this.
   */
  maxRetryMs: number;
  /** How long to leave Govee alone when it keeps sending 429. */
  pauseMs: number;
}

/**
 * The command limits are Govee's. It also allows 30 state requests a minute
 * for each light, and 30 requests a minute for the list. Its reference has no
 * limit for a day, but other sources say 10,000 for the account. States stay
 * well under that, and leave room for commands.
 *
 * See https://developer.govee.com/reference/control-you-devices
 */
export const DEFAULT_LIMITS: GoveeLimits = {
  light: { perSecond: 2, burst: 6 },
  account: { perSecond: 12, burst: 80 },
  lightsMs: 5 * 60_000,
  stateMs: 30_000,
  statesPerDay: 8_000,
  requestTimeoutMs: 15_000,
  retryMs: 1_000,
  maxRetryMs: 8_000,
  pauseMs: 60_000,
};
