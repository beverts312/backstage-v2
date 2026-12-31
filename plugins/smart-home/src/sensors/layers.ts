import {
  PlanLayerItem,
  PlanLayerRoom,
  PlanMark,
  UsePlanLayer,
} from '@beverts312/backstage-plugin-places-react';
import { useTemperatureUnit } from '@beverts312/backstage-plugin-smart-home-react';
import { useMemo } from 'react';
import { describeSensors, scaleOf, tonesOf } from './describe';
import { PlanMeasure } from './measures';
import { useSensors } from './useSensors';

const createLayer =
  (measure: PlanMeasure): UsePlanLayer =>
  ({ rooms, items }) => {
    const all = useMemo(
      () => [...rooms.flatMap(room => room.items ?? []), ...items],
      [rooms, items],
    );
    const { states, staleAfterMs, error } = useSensors(all);
    const temperatureUnit = useTemperatureUnit();
    return useMemo(() => {
      const marksOf = <T extends { ref: string }>(
        list: T[],
        sensorsOf: (entry: T) => PlanLayerItem[],
      ): Record<string, PlanMark> =>
        Object.fromEntries(
          list.flatMap(entry => {
            const description = describeSensors(
              measure,
              sensorsOf(entry).flatMap(({ ref }) => states?.get(ref) ?? []),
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
        ...(measure !== 'motion' && {
          scale: scaleOf(measure, temperatureUnit),
        }),
        tones: tonesOf(measure),
        isLoading: !states && !error,
        error,
      };
    }, [rooms, all, states, staleAfterMs, error, temperatureUnit]);
  };

/** The layer of each measure. */
export const layers: Record<PlanMeasure, UsePlanLayer> = {
  temperature: createLayer('temperature'),
  humidity: createLayer('humidity'),
  light: createLayer('light'),
  motion: createLayer('motion'),
};
