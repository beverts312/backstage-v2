import { useApiHolder } from '@backstage/frontend-plugin-api';
import { signalApiRef } from '@backstage/plugin-signals-react';
import {
  HUE_SIGNALS_CHANNEL,
  HueEvent,
} from '@beverts312/backstage-plugin-hue-common';
import { useEffect } from 'react';

/** For when signals are not installed, or one was missed. */
const POLL_INTERVAL_MS = 30_000;

/** Signals take a moment to connect, and what changes meanwhile is missed. */
const CATCH_UP_DELAY_MS = 2_000;

/**
 * Calls `reload` for each Hue event that `concerns` accepts, and now and then
 * while the page is visible. Both must be stable.
 */
export function useLiveReload(
  reload: () => void,
  concerns: (event: HueEvent) => boolean,
) {
  const signals = useApiHolder().get(signalApiRef);
  useEffect(() => {
    const subscription = signals?.subscribe(HUE_SIGNALS_CHANNEL, message => {
      if (concerns(message as HueEvent)) {
        reload();
      }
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
      clearTimeout(catchUp);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', reloadIfVisible);
    };
  }, [signals, reload, concerns]);
}
