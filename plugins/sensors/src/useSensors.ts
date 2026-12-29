import { useApi } from '@backstage/frontend-plugin-api';
import { useLiveReload } from '@beverts312/backstage-plugin-live-reload-react';
import { PlanLayerItem } from '@beverts312/backstage-plugin-places-react';
import {
  SENSOR_ID_ANNOTATION,
  SENSORS_SIGNALS_CHANNEL,
  SensorsEvent,
  SensorState,
} from '@beverts312/backstage-plugin-sensors-common';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sensorsApiRef } from './api';
import { isRefusal } from './isRefusal';

export interface SensorsSnapshot {
  /** By entity ref. Those that can't be read are left out. */
  states?: Map<string, SensorState>;
  /** How old a reading may be. It is known if there are states. */
  staleAfterMs: number;
  /** Why the backend could not be asked last time. */
  error?: Error;
}

const NOTHING: SensorsSnapshot = { staleAfterMs: 0 };

const sensorIdOf = (item: PlanLayerItem) =>
  item.annotations?.[SENSOR_ID_ANNOTATION];

export const isSensorItem = (item: PlanLayerItem) =>
  sensorIdOf(item) !== undefined;

/**
 * The live state of all sensors among some items, in one request. `items` has to
 * be the same array until there are others.
 */
export function useSensors(items: PlanLayerItem[]): SensorsSnapshot {
  const api = useApi(sensorsApiRef);
  const [snapshot, setSnapshot] = useState(NOTHING);
  const reloadRef = useRef(() => {});

  const { refs, ids } = useMemo(() => {
    const sensors = items.filter(isSensorItem);
    return {
      // Something can be in two rooms.
      refs: [...new Set(sensors.map(({ ref }) => ref))],
      ids: new Set(sensors.map(sensorIdOf)),
    };
  }, [items]);

  useEffect(() => {
    let isStopped = false;
    let isLoading = false;
    let isOutdated = false;

    const load = async (): Promise<SensorsSnapshot> => {
      const { staleAfterMs, items: found } = refs.length
        ? await api.getSensors(refs)
        : { staleAfterMs: 0, items: [] };
      return {
        staleAfterMs,
        states: new Map(
          found.flatMap(({ entityRef, state }) =>
            state ? [[entityRef, state] as const] : [],
          ),
        ),
      };
    };
    // Many sensors can change at once, so only one request is made at a time, and
    // one more for what changed meanwhile.
    const reload = async () => {
      isOutdated = true;
      if (isLoading) {
        return;
      }
      isLoading = true;
      while (isOutdated && !isStopped) {
        isOutdated = false;
        let update: (previous: SensorsSnapshot) => SensorsSnapshot;
        try {
          const next = await load();
          update = () => next;
        } catch (e) {
          const error = e as Error;
          // Readings have a time, so they can stay while the backend is away.
          update = previous => ({
            ...(isRefusal(error) ? NOTHING : previous),
            error,
          });
        }
        if (!isStopped) {
          setSnapshot(update);
        }
      }
      isLoading = false;
    };
    reloadRef.current = reload;
    setSnapshot(NOTHING);
    reload();
    return () => {
      isStopped = true;
    };
  }, [api, refs]);

  const concerns = useCallback(
    (event: SensorsEvent) => event.sensorIds.some(id => ids.has(id)),
    [ids],
  );
  const reload = useCallback(() => reloadRef.current(), []);
  useLiveReload({ channel: SENSORS_SIGNALS_CHANNEL, concerns, reload });
  return snapshot;
}
