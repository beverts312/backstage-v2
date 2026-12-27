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
  /** A longer wait than this is an error instead. */
  maxRetryMs: number;
  /** How long to leave Govee alone when it keeps sending 429. */
  pauseMs: number;
}

/**
 * The command limits are Govee's. It also allows 30 state requests a minute
 * for each light. Some sources have a limit of 10,000 requests a day for the
 * account, so states stay well under that and leave room for commands.
 */
export const DEFAULT_LIMITS: GoveeLimits = {
  light: { perSecond: 2, burst: 6 },
  account: { perSecond: 12, burst: 80 },
  lightsMs: 5 * 60_000,
  stateMs: 30_000,
  statesPerDay: 8_000,
  requestTimeoutMs: 15_000,
  retryMs: 1_000,
  maxRetryMs: 10_000,
  pauseMs: 60_000,
};
