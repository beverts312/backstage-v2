import { useApi } from '@backstage/frontend-plugin-api';
import { useLiveReload } from '@beverts312/backstage-plugin-live-reload-react';
import {
  NEST_SIGNALS_CHANNEL,
  NestEvent,
  NestStateChange,
  NestThermostatWithState,
} from '@beverts312/backstage-plugin-nest-common';
import { useCallback, useEffect, useRef, useState } from 'react';
import { nestApiRef } from './api';
import { ThermostatSnapshot, ThermostatStore } from './ThermostatStore';

/**
 * The live state of a thermostat, and a function to change it. `initial` is
 * shown until the state is loaded, if it is already known.
 */
export function useThermostat(
  deviceId: string,
  initial?: NestThermostatWithState,
) {
  const api = useApi(nestApiRef);
  const initialRef = useRef(initial);
  initialRef.current = initial;
  const [snapshot, setSnapshot] = useState<ThermostatSnapshot>({
    thermostat: initial,
  });
  const storeRef = useRef<ThermostatStore>();

  useEffect(() => {
    const store = new ThermostatStore(
      {
        load: () => api.getThermostat(deviceId),
        change: change => api.changeState(deviceId, change),
      },
      setSnapshot,
      initialRef.current,
    );
    storeRef.current = store;
    setSnapshot({ thermostat: initialRef.current });
    store.load();
    return () => store.stop();
  }, [api, deviceId]);

  const concerns = useCallback(
    (event: NestEvent) =>
      event.type !== 'state' || event.deviceIds.includes(deviceId),
    [deviceId],
  );
  const reload = useCallback(() => {
    storeRef.current?.load();
  }, []);
  useLiveReload({ channel: NEST_SIGNALS_CHANNEL, concerns, reload });

  const change = useCallback((next: NestStateChange) => {
    storeRef.current?.change(next);
  }, []);
  return { snapshot, change };
}
