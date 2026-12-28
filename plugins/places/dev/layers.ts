import {
  PlanLayerBlueprint,
  PlanLayerData,
  PlanLayerInput,
  PlanMark,
} from '@beverts312/backstage-plugin-places-react';
import { useEffect, useMemo, useState } from 'react';

const MOST = 6;

/** An amount of each room: how many things are in it. */
export function useContentsLayer({ rooms }: PlanLayerInput): PlanLayerData {
  return useMemo(
    () => ({
      rooms: Object.fromEntries(
        rooms.map(({ ref, items = [] }): [string, PlanMark] => [
          ref,
          {
            value: String(items.length),
            description:
              items.length === 1 ? '1 thing' : `${items.length} things`,
            level: items.length / MOST,
          },
        ]),
      ),
      scale: { colors: 'sequential', from: 'Empty', to: `${MOST} or more` },
    }),
    [rooms],
  );
}

/** A made-up state of each item, which changes every few seconds. */
export function useStatusLayer({ rooms, items }: PlanLayerInput) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick(current => current + 1), 3000);
    return () => clearInterval(timer);
  }, []);
  return useMemo((): PlanLayerData => {
    const isOff = (i: number) => (i + tick) % 4 === 0;
    const everything = [...rooms.flatMap(room => room.items ?? []), ...items];
    return {
      items: Object.fromEntries(
        everything.map(({ ref }, i): [string, PlanMark] => [
          ref,
          isOff(i)
            ? { value: 'off', description: 'switched off', tone: 'danger' }
            : { description: 'switched on', tone: 'success' },
        ]),
      ),
      tones: { success: 'On', danger: 'Off' },
    };
  }, [rooms, items, tick]);
}

export const contentsLayer = PlanLayerBlueprint.make({
  name: 'contents',
  params: { title: 'Contents', loader: async () => useContentsLayer },
});

export const statusLayer = PlanLayerBlueprint.make({
  name: 'status',
  params: { title: 'Example status', loader: async () => useStatusLayer },
});
