import { Context } from '@temporalio/activity';
import type { ImportLogger } from '@beverts312/backstage-plugin-cloud-resources-import';

/** Cancelling reaches an activity with a heartbeat, so keep this short. */
export const HEARTBEAT_INTERVAL_MS = 5_000;

/**
 * Heartbeat while `fn` runs, so Temporal notices a dead worker and can
 * deliver cancellation.
 */
export async function withHeartbeat<T>(
  fn: (ctx: { signal: AbortSignal; logger: ImportLogger }) => Promise<T>,
): Promise<T> {
  const context = Context.current();
  context.heartbeat();
  const timer = setInterval(() => context.heartbeat(), HEARTBEAT_INTERVAL_MS);
  try {
    return await fn({
      signal: context.cancellationSignal,
      logger: {
        info: message => context.log.info(message),
        warn: message => context.log.warn(message),
        debug: message => context.log.debug(message),
      },
    });
  } catch (e) {
    // Report a cancelled activity as cancelled, not failed.
    if (context.cancellationSignal.aborted) await context.cancelled;
    throw e;
  } finally {
    clearInterval(timer);
  }
}
