import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';

/** For requests that Temporal or a worker should answer right away. */
export const REQUEST_TIMEOUT_MS = 10_000;

/** The messages of an error and its causes, without repeats. */
export function messagesOf(error: unknown): string {
  const messages: string[] = [];
  let next = error;
  while (next instanceof Error) {
    if (next.message && !messages.includes(next.message)) {
      messages.push(next.message);
    }
    next = next.cause;
  }
  return messages.join(': ') || 'no reason was given';
}

/**
 * Waits for `run`, until it takes too long or the task is cancelled. `run` gets
 * a signal that is aborted when nobody waits for it any more.
 */
export async function waitFor<T>(
  options: { timeoutMs: number; signal?: AbortSignal },
  run: (stop: AbortSignal) => Promise<T>,
): Promise<{ value: T } | 'timeout' | 'aborted'> {
  const { timeoutMs, signal } = options;
  const stop = new AbortController();
  const timeout = async () => {
    await sleep(timeoutMs, undefined, { signal: stop.signal });
    return 'timeout' as const;
  };
  const abort = async (taskSignal: AbortSignal) => {
    if (!taskSignal.aborted) {
      await once(taskSignal, 'abort', { signal: stop.signal });
    }
    return 'aborted' as const;
  };
  try {
    return await Promise.race([
      // First, as it also has to win if the task was cancelled already.
      ...(signal ? [abort(signal)] : []),
      run(stop.signal).then(value => ({ value })),
      timeout(),
    ]);
  } finally {
    // Ends the others, and removes the listener from the task's signal, which
    // outlives this step.
    stop.abort();
  }
}
