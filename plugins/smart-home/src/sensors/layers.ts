import {
  PlanLayerItem,
  PlanLayerRoom,
  PlanMark,
  UsePlanLayer,
} from '@beverts312/backstage-plugin-places-react';
import {
  Measure,
  MEASURES,
} from '@beverts312/backstage-plugin-smart-home-common';
import { useTemperatureUnit } from '@beverts312/backstage-plugin-smart-home-react';
import { useMemo } from 'react';
import { describeSensors, scaleOf, tonesOf } from './describe';
import { isNumeric } from './measures';
import { sensorsOf, useSensors } from './useSensors';

const createLayer =
  (measure: Measure): UsePlanLayer =>
  ({ rooms, items }) => {
    const all = useMemo(
      () => [...rooms.flatMap(room => room.items ?? []), ...items],
      [rooms, items],
    );
    const snapshot = useSensors(all);
    const { states, staleAfterMs, error } = snapshot;
    const temperatureUnit = useTemperatureUnit();
    return useMemo(() => {
      const marksOf = <T extends { ref: string }>(
        list: T[],
        itemsOf: (entry: T) => PlanLayerItem[],
      ): Record<string, PlanMark> =>
        Object.fromEntries(
          list.flatMap(entry => {
            const description = describeSensors(
              measure,
              sensorsOf(itemsOf(entry), snapshot),
              { staleAfterMs, temperatureUnit },
            );
            if (!description) {
              return [];
            }
            const { text, ...mark } = description;
            return [[entry.ref, { ...mark, description: text }]];
          }),
        );
      return {
        rooms: marksOf(rooms, (room: PlanLayerRoom) => room.items ?? []),
        items: marksOf(all, item => [item]),
        ...(isNumeric(measure) && {
          scale: scaleOf(measure, temperatureUnit),
        }),
        tones: tonesOf(measure),
        isLoading: !states && !error,
        error,
      };
    }, [rooms, all, snapshot, states, staleAfterMs, error, temperatureUnit]);
  };

/** The layer of each measure. */
export const layers = Object.fromEntries(
  MEASURES.map(measure => [measure, createLayer(measure)]),
) as Record<Measure, UsePlanLayer>;
