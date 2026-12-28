import { WindowLimit } from './WindowLimiter';

/** How often Google is asked for something. Tests use shorter times. */
export interface NestLimits {
  /** Of commands to one thermostat. */
  thermostat: WindowLimit[];
  /** Of commands to all thermostats together. */
  account: WindowLimit[];
  /** Of reading the thermostats. */
  reads: WindowLimit[];
  /** A longer wait than this is an error instead. */
  maxWaitMs: number;
  /** How long to leave Google alone after a 429 that does not say how long. */
  pauseMs: number;
  requestTimeoutMs: number;
  /** How long what was read is good for, without events. */
  stateMs: number;
  /** How long it is good for while events come in. */
  resyncMs: number;
  /** When to read again after a change that also changes something unknown. */
  settleMs: number;
  /** The least time from one pull of events to the next. */
  pullMs: number;
  /** The first wait after events fail; it doubles. */
  retryMs: number;
  maxRetryMs: number;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * The request limits are Google's.
 *
 * See https://developers.google.com/nest/device-access/project/limits
 */
export const DEFAULT_LIMITS: NestLimits = {
  thermostat: [
    { count: 5, ms: MINUTE },
    { count: 100, ms: HOUR },
  ],
  account: [{ count: 10, ms: MINUTE }],
  reads: [{ count: 5, ms: MINUTE }],
  maxWaitMs: 10_000,
  pauseMs: MINUTE,
  requestTimeoutMs: 15_000,
  stateMs: 30_000,
  resyncMs: HOUR,
  settleMs: 3_000,
  pullMs: 1_000,
  retryMs: 1_000,
  maxRetryMs: MINUTE,
};
