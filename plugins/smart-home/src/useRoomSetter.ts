import {
  SetPlaces,
  useCanSetPlaces,
  useSetPlaces,
} from '@beverts312/backstage-plugin-places-react';
import { useState } from 'react';
import { ListedDevice } from './listing';

/** Puts devices that are in no room in one. */
export interface RoomSetter {
  isAllowed: boolean;
  placing: SetPlaces;
  /** The refs of the selected devices. Some may no longer be there. */
  selected: ReadonlySet<string>;
  select: (entityRefs: string[], isSelected: boolean) => void;
  /** Those to choose a room for in the dialog, if it is open. */
  open?: ListedDevice[];
  setOpen: (devices: ListedDevice[]) => void;
  close: () => void;
}

/**
 * For the whole page, so that saving goes on while the user looks at something else.
 *
 * @param onDone - Once the catalog has the devices in their rooms.
 */
export function useRoomSetter(onDone: () => void): RoomSetter {
  const isAllowed = useCanSetPlaces();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<ListedDevice[]>();
  const placing = useSetPlaces(() => {
    setOpen(undefined);
    setSelected(new Set());
    onDone();
  });
  return {
    isAllowed,
    placing,
    selected,
    select: (entityRefs, isSelected) =>
      setSelected(previous => {
        const next = new Set(previous);
        entityRefs.forEach(ref =>
          isSelected ? next.add(ref) : next.delete(ref),
        );
        return next;
      }),
    open,
    setOpen: devices => {
      placing.reset();
      setOpen(devices);
    },
    close: () => {
      setOpen(undefined);
      placing.reset();
    },
  };
}
