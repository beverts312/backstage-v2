import { setTimeout as sleep } from 'timers/promises';
import { stopped, tooMany } from './errors';

/** At most `count` in any `ms` milliseconds. */
export interface WindowLimit {
  count: number;
  ms: number;
}

/** Lets requests through no faster than some limits, in the order they came. */
export class WindowLimiter {
  /** When requests were let through, oldest first. */
  private taken: number[] = [];
  private last: Promise<void> = Promise.resolve();

  constructor(
    private readonly limits: WindowLimit[],
    private readonly maxWaitMs: number,
    private readonly signal: AbortSignal,
  ) {}

  /**
   * Resolves when this many requests may be sent. Throws a
   * `NestRateLimitError` right away if that takes too long, and rejects when
   * aborted.
   */
  take(count = 1): Promise<void> {
    const turn = this.last.then(async () => {
      const wait = this.waitFor(count);
      if (wait > this.maxWaitMs) {
        throw tooMany(wait);
      }
      if (wait > 0) {
        await sleep(wait, undefined, { signal: this.signal }).catch(() => {
          throw stopped();
        });
      }
      const now = performance.now();
      this.taken.push(...Array(count).fill(now));
    });
    this.last = turn.catch(() => {});
    return turn;
  }

  private waitFor(count: number): number {
    const now = performance.now();
    const longest = Math.max(...this.limits.map(({ ms }) => ms));
    this.taken = this.taken.filter(at => at > now - longest);
    const waits = this.limits.map(limit => {
      // The one that has to be out of the window first.
      const at = this.taken[this.taken.length + count - limit.count - 1];
      return at === undefined ? 0 : Math.ceil(at + limit.ms - now) + 1;
    });
    return Math.max(0, ...waits);
  }
}
