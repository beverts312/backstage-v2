import { SetPlaceDialog } from '@beverts312/backstage-plugin-places-react';
import { RoomSetter } from '../useRoomSetter';

/** Chooses the room of the devices that it is open for. */
export function SetRoomDialog({ roomSetter }: { roomSetter: RoomSetter }) {
  const { close, open, placing } = roomSetter;
  if (!open) {
    return null;
  }
  const suggested = new Set(open.map(device => device.suggested?.ref));
  return (
    <SetPlaceDialog
      things={open.map(({ entityRef, name, placeRefs }) => ({
        entityRef,
        title: name,
        placeRefs,
      }))}
      placing={placing}
      suggested={suggested.size === 1 ? [...suggested][0] : undefined}
      onClose={close}
    />
  );
}
