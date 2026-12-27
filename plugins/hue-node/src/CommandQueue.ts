import { HueStateChange } from '@beverts312/backstage-plugin-hue-common';

/** The bridge had too many requests; the command should be sent again. */
export class TooManyRequestsError extends Error {}

export interface Command {
  /** Commands with the same key set the same thing. */
  key: string;
  /** Group commands may be sent less often. */
  group: boolean;
  change: HueStateChange;
  send(change: HueStateChange): Promise<void>;
}

interface Job extends Command {
  attempts: number;
  waiters: Array<{ resolve(): void; reject(error: unknown): void }>;
}

/** Signify's guidance: 10 commands a second to lights, 1 to groups. */
export interface QueueLimits {
  commandIntervalMs: number;
  groupIntervalMs: number;
  /** The wait after the bridge says it had too many; doubles every time. */
  retryMs: number;
  maxAttempts: number;
}

export const DEFAULT_LIMITS: QueueLimits = {
  commandIntervalMs: 100,
  groupIntervalMs: 1000,
  retryMs: 1000,
  maxAttempts: 4,
};

/** Both changes are normalized, so an `on: false` has nothing else. */
function mergeChanges(
  older: HueStateChange,
  newer: HueStateChange,
): HueStateChange {
  if (!newer.on) {
    return newer;
  }
  const { color, temperature, ...rest } = older;
  const replacesColor =
    newer.color !== undefined || newer.temperature !== undefined;
  return {
    ...rest,
    ...(color !== undefined && !replacesColor ? { color } : {}),
    ...(temperature !== undefined && !replacesColor ? { temperature } : {}),
    ...newer,
  };
}

/**
 * Sends commands to one bridge, one at a time and no faster than it allows.
 *
 * There is a single queue, so turning a room off and then a lamp in it on
 * happens in that order. A waiting command that is followed by another with
 * the same key is merged into it and takes the later one's place, so dragging
 * a slider sends only the latest value.
 */
export class CommandQueue {
  private jobs: Job[] = [];
  private running = false;
  private stopped = false;
  private lastCommandAt = -Infinity;
  private lastGroupAt = -Infinity;
  private pausedUntil = -Infinity;
  private wake?: () => void;

  constructor(private readonly limits: QueueLimits = DEFAULT_LIMITS) {}

  push(command: Command): Promise<void> {
    if (this.stopped) {
      return Promise.reject(new Error('The Hue service has stopped'));
    }
    return new Promise((resolve, reject) => {
      const waiting = this.take(command.key);
      this.jobs.push({
        ...command,
        change: waiting
          ? mergeChanges(waiting.change, command.change)
          : command.change,
        attempts: waiting?.attempts ?? 0,
        waiters: [...(waiting?.waiters ?? []), { resolve, reject }],
      });
      void this.run();
    });
  }

  stop() {
    this.stopped = true;
    this.wake?.();
    const error = new Error('The Hue service has stopped');
    this.jobs.forEach(job => job.waiters.forEach(w => w.reject(error)));
    this.jobs = [];
  }

  private take(key: string): Job | undefined {
    const index = this.jobs.findIndex(job => job.key === key);
    return index < 0 ? undefined : this.jobs.splice(index, 1)[0];
  }

  private async run() {
    if (this.running) {
      return;
    }
    this.running = true;
    while (this.jobs.length) {
      const wait = this.sendAt(this.jobs[0]) - performance.now();
      if (wait > 0) {
        // The first job can be another one after waiting, so look again.
        await this.sleep(wait);
        continue;
      }
      const job = this.jobs.shift()!;
      this.lastCommandAt = performance.now();
      if (job.group) {
        this.lastGroupAt = this.lastCommandAt;
      }
      try {
        await job.send(job.change);
        job.waiters.forEach(w => w.resolve());
      } catch (error) {
        this.onError(job, error);
      }
    }
    this.running = false;
  }

  private onError(job: Job, error: unknown) {
    const attempts = job.attempts + 1;
    if (
      !(error instanceof TooManyRequestsError) ||
      attempts >= this.limits.maxAttempts ||
      this.stopped
    ) {
      job.waiters.forEach(w => w.reject(error));
      return;
    }
    this.pausedUntil =
      performance.now() + this.limits.retryMs * 2 ** (attempts - 1);
    const index = this.jobs.findIndex(({ key }) => key === job.key);
    if (index < 0) {
      this.jobs.unshift({ ...job, attempts });
      return;
    }
    // A newer change came in meanwhile and keeps its place.
    const newer = this.jobs[index];
    this.jobs[index] = {
      ...newer,
      attempts,
      change: mergeChanges(job.change, newer.change),
      waiters: [...job.waiters, ...newer.waiters],
    };
  }

  private sendAt(job: Job): number {
    return Math.max(
      this.pausedUntil,
      this.lastCommandAt + this.limits.commandIntervalMs,
      job.group ? this.lastGroupAt + this.limits.groupIntervalMs : -Infinity,
    );
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => {
      const timer = setTimeout(resolve, ms);
      this.wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }
}
