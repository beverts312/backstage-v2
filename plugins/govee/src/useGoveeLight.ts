import { useApi } from '@backstage/frontend-plugin-api';
import {
  GOVEE_SIGNALS_CHANNEL,
  GoveeEvent,
  GoveeLightWithState,
  GoveeStateChange,
} from '@beverts312/backstage-plugin-govee-common';
import { useLight } from '@beverts312/backstage-plugin-lights-react';
import { useCallback, useMemo } from 'react';
import { goveeApiRef } from './api';

/** Govee allows two commands a second to a light. */
const CHANGE_INTERVAL_MS = 500;

/**
 * The live state of a light, and a function to change it. `initial` is shown
 * until the state is loaded, if it is already known.
 */
export function useGoveeLight(deviceId: string, initial?: GoveeLightWithState) {
  const api = useApi(goveeApiRef);
  const client = useMemo(
    () => ({
      load: () => api.getLight(deviceId),
      change: (change: GoveeStateChange) => api.changeState(deviceId, change),
    }),
    [api, deviceId],
  );
  const concerns = useCallback(
    (event: GoveeEvent) =>
      event.type !== 'state' || event.deviceIds.includes(deviceId),
    [deviceId],
  );
  return useLight({
    client,
    channel: GOVEE_SIGNALS_CHANNEL,
    concerns,
    initial,
    changeIntervalMs: CHANGE_INTERVAL_MS,
  });
}
