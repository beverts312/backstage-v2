import { useApi } from '@backstage/frontend-plugin-api';
import {
  HUE_SIGNALS_CHANNEL,
  HueEvent,
  HueResourceWithState,
  HueStateChange,
  HueTargetRef,
} from '@beverts312/backstage-plugin-hue-common';
import { useLight } from '@beverts312/backstage-plugin-lights-react';
import { useCallback, useMemo } from 'react';
import { hueApiRef } from './api';

/**
 * The live state of a light, room or zone, and a function to change it.
 * `initial` is shown until the state is loaded, if it is already known.
 */
export function useHueTarget(
  { bridge, resourceId }: HueTargetRef,
  initial?: HueResourceWithState,
) {
  const api = useApi(hueApiRef);
  const client = useMemo(() => {
    const target = { bridge, resourceId };
    return {
      load: () => api.getResource(target),
      change: (change: HueStateChange) => api.changeState(target, change),
    };
  }, [api, bridge, resourceId]);
  const concerns = useCallback(
    (event: HueEvent) =>
      event.bridge === bridge &&
      (event.type !== 'state' || event.resourceIds.includes(resourceId)),
    [bridge, resourceId],
  );
  return useLight({ client, channel: HUE_SIGNALS_CHANNEL, concerns, initial });
}
