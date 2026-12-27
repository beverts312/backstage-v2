import { setTimeout as sleep } from 'timers/promises';
import { stopped } from './errors';

export interface TokenBucketLimit {
  perSecond: number;
  /** How many can go at once after a quiet time. */
  burst: number;
}

/** Lets requests through no faster than a limit, in the order they came. */
export class TokenBucket {
  private tokens: number;
  private updatedAt = performance.now();
  private last: Promise<void> = Promise.resolve();

  constructor(
    private readonly limit: TokenBucketLimit,
    private readonly signal: AbortSignal,
  ) {
    this.tokens = limit.burst;
  }

  /** Resolves when a request may be sent. Rejects when aborted. */
  take(): Promise<void> {
    const turn = this.last.then(async () => {
      this.refill();
      while (this.tokens < 1) {
        await sleep(
          Math.ceil(((1 - this.tokens) * 1000) / this.limit.perSecond),
          undefined,
          { signal: this.signal },
        ).catch(() => {
          throw stopped();
        });
        this.refill();
      }
      this.tokens -= 1;
    });
    this.last = turn.catch(() => {});
    return turn;
  }

  private refill() {
    const now = performance.now();
    this.tokens = Math.min(
      this.limit.burst,
      this.tokens + ((now - this.updatedAt) * this.limit.perSecond) / 1000,
    );
    this.updatedAt = now;
  }
}
