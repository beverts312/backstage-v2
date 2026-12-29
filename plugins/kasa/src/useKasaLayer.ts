import { KasaDevice } from '@beverts312/backstage-plugin-kasa-common';
import {
  PlanLayerItem,
  PlanMark,
  UsePlanLayer,
} from '@beverts312/backstage-plugin-places-react';
import { useMemo } from 'react';
import { useKasaDevices } from './useKasaDevices';

interface Count {
  on: number;
  off: number;
  /** What these are now isn't known. */
  offline: number;
}

/** Each outlet of a strip counts. */
function countOf(devices: KasaDevice[]): Count {
  const count: Count = { on: 0, off: 0, offline: 0 };
  for (const { on, outlets, reachable } of devices) {
    for (const part of outlets ?? [{ on }]) {
      if (!reachable) {
        count.offline++;
      } else if (part.on) {
        count.on++;
      } else {
        count.off++;
      }
    }
  }
  return count;
}

function toneOf({ on, offline }: Count): PlanMark['tone'] {
  if (on) {
    return 'success';
  }
  return offline ? 'warning' : 'neutral';
}

/** Says on or off for one, and how many are on for more. */
function describe(devices: KasaDevice[], noun: string): PlanMark {
  const count = countOf(devices);
  const { on, off, offline } = count;
  const total = on + off + offline;
  const tone = toneOf(count);
  if (offline === total) {
    return {
      value: 'offline',
      description: total === 1 ? 'offline' : `all ${total} ${noun} offline`,
      tone,
    };
  }
  if (total === 1) {
    const [{ brightness }] = devices;
    const state = on ? 'on' : 'off';
    return {
      value: state,
      description:
        on && brightness !== undefined ? `on, at ${brightness}%` : state,
      tone,
    };
  }
  return {
    value: `${on} of ${total} on`,
    description: `${on} of ${total} ${noun} on${
      offline ? `, ${offline} offline` : ''
    }`,
    tone,
  };
}

/** Shows what is switched on. */
export const useKasaLayer: UsePlanLayer = ({ rooms, items }) => {
  const { devices, error } = useKasaDevices();
  return useMemo(() => {
    const byRef = new Map(devices?.map(device => [device.entityRef, device]));
    const marksOf = (
      entries: Array<{ ref: string; items: PlanLayerItem[] }>,
      noun: string,
    ): Record<string, PlanMark> =>
      Object.fromEntries(
        entries.flatMap(entry => {
          // Something can be listed twice.
          const refs = new Set(entry.items.map(({ ref }) => ref));
          const found = [...refs].flatMap(ref => byRef.get(ref) ?? []);
          return found.length ? [[entry.ref, describe(found, noun)]] : [];
        }),
      );
    const all = [...rooms.flatMap(room => room.items ?? []), ...items];
    return {
      rooms: marksOf(
        rooms.map(room => ({ ref: room.ref, items: room.items ?? [] })),
        'Kasa devices',
      ),
      items: marksOf(
        all.map(item => ({ ref: item.ref, items: [item] })),
        'outlets',
      ),
      tones: { success: 'On', neutral: 'Off', warning: 'Offline' },
      isLoading: !devices && !error,
      error,
    };
  }, [rooms, items, devices, error]);
};
