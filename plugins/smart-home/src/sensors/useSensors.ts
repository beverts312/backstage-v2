import { ResponseError } from '@backstage/errors';
import { useApi } from '@backstage/frontend-plugin-api';
import { useLiveReload } from '@beverts312/backstage-plugin-live-reload-react';
import { PlanLayerItem } from '@beverts312/backstage-plugin-places-react';
import {
  SMART_HOME_SIGNALS_CHANNEL,
  SmartHomeEvent,
} from '@beverts312/backstage-plugin-smart-home-common';
import { smartHomeApiRef } from '@beverts312/backstage-plugin-smart-home-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isDeviceItem } from '../planItem';
import { SensorState } from './describe';

/** Whether the backend says that there is nothing to see for this user. */
const isRefusal = (error: Error) =>
  ResponseError.is(error) && [401, 403].includes(error.statusCode);

/** Everyone who gets signals about readings may see them. */
const concerns = (event: SmartHomeEvent) =>
  event.type === 'devices' || event.capabilities.includes('sensor');

export interface SensorsSnapshot {
  /** By entity ref. Those that can't be read are left out, and devices without a sensor. */
  states?: Map<string, SensorState>;
  /** The sensors that the user may see, but that have no state now. */
  broken: Set<string>;
  /** How old a reading may be. It is known if there are states. */
  staleAfterMs: number;
  /** Why the backend could not be asked last time. */
  error?: Error;
}

const NOTHING: SensorsSnapshot = { broken: new Set(), staleAfterMs: 0 };

/**
 * The live readings of all devices among some items, in one request. It asks for nothing
 * else, as vendors limit how often lights can be asked for. `items` has to be the same
 * array until there are others.
 */
export function useSensors(items: PlanLayerItem[]): SensorsSnapshot {
  const api = useApi(smartHomeApiRef);
  const [snapshot, setSnapshot] = useState(NOTHING);
  const reloadRef = useRef(() => {});

  const refs = useMemo(
    // Something can be in two rooms.
    () => [...new Set(items.filter(isDeviceItem).map(({ ref }) => ref))],
    [items],
  );

  useEffect(() => {
    let isStopped = false;
    let isLoading = false;
    let isOutdated = false;

    const load = async (): Promise<SensorsSnapshot> => {
      const found = refs.length
        ? await api.getDevices(refs, { capabilities: ['sensor'] })
        : [];
      return {
        // The same for all.
        staleAfterMs: found.find(each => each.staleAfterMs)?.staleAfterMs ?? 0,
        states: new Map(
          found.flatMap(({ entityRef, state }) =>
            state?.sensor
              ? [
                  [
                    entityRef,
                    { reachable: state.reachable, readings: state.sensor },
                  ] as const,
                ]
              : [],
          ),
        ),
        broken: new Set(
          found.flatMap(({ entityRef, problem, state }) =>
            problem && problem.reason !== 'not-allowed' && !state?.sensor
              ? entityRef
              : [],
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
            ...(isRefusal(error)
              ? { ...NOTHING, states: new Map() }
              : previous),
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

  const reload = useCallback(() => reloadRef.current(), []);
  useLiveReload({ channel: SMART_HOME_SIGNALS_CHANNEL, concerns, reload });
  return snapshot;
}

/**
 * What describes the sensors among some items. One that can't be read has no readings, so
 * that it counts as unknown.
 */
export const sensorsOf = (
  items: PlanLayerItem[],
  { broken, states }: Pick<SensorsSnapshot, 'broken' | 'states'>,
): (SensorState & { title: string })[] =>
  items.flatMap(({ measures, ref, title }) => {
    const state =
      states?.get(ref) ??
      (broken.has(ref) ? { reachable: false, readings: {} } : undefined);
    return state ? [{ ...state, measures, title }] : [];
  });
