import { useApiHolder } from '@backstage/frontend-plugin-api';
import { signalApiRef } from '@backstage/plugin-signals-react';
import { useEffect } from 'react';

/** For when signals are not installed, or one was missed. */
const POLL_INTERVAL_MS = 30_000;

/** Signals take a moment to connect, and what changes meanwhile is missed. */
const CATCH_UP_DELAY_MS = 2_000;

/**
 * Calls `reload` for each message on a signals channel that `concerns`
 * accepts, and now and then while the page is visible. Both functions must be
 * stable. Without the signals plugin, it only does the latter.
 *
 * With `coalesceMs`, it is called that long after a message, once for all that
 * came meanwhile. That is for lists, where many things can change at once.
 *
 * @public
 */
export function useLiveReload<TEvent>(options: {
  channel: string;
  concerns: (event: TEvent) => boolean;
  reload: () => void;
  coalesceMs?: number;
}) {
  const { channel, concerns, reload, coalesceMs } = options;
  const signals = useApiHolder().get(signalApiRef);
  useEffect(() => {
    let pending: ReturnType<typeof setTimeout> | undefined;
    const subscription = signals?.subscribe(channel, message => {
      if (!concerns(message as TEvent)) {
        return;
      }
      if (coalesceMs === undefined) {
        reload();
        return;
      }
      pending ??= setTimeout(() => {
        pending = undefined;
        reload();
      }, coalesceMs);
    });
    const reloadIfVisible = () => {
      if (document.visibilityState === 'visible') {
        reload();
      }
    };
    const catchUp = signals && setTimeout(reload, CATCH_UP_DELAY_MS);
    const timer = setInterval(reloadIfVisible, POLL_INTERVAL_MS);
    // A phone that was asleep may have missed signals.
    document.addEventListener('visibilitychange', reloadIfVisible);
    return () => {
      subscription?.unsubscribe();
      clearTimeout(pending);
      clearTimeout(catchUp);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', reloadIfVisible);
    };
  }, [signals, channel, reload, concerns, coalesceMs]);
}
