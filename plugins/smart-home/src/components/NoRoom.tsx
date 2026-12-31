import { Button, Checkbox, Flex, Text } from '@backstage/ui';
import { ListedDevice } from '../listing';
import { RoomSetter } from '../useRoomSetter';

/** Selects devices that are in no room, and puts several in one at once. */
export function NoRoomToolbar(props: {
  devices: ListedDevice[];
  roomSetter: RoomSetter;
}) {
  const { devices, roomSetter } = props;
  const { placing, select, selected, setOpen } = roomSetter;
  const chosen = devices.filter(({ entityRef }) => selected.has(entityRef));
  const suggestions = devices.flatMap(({ entityRef, suggested }) =>
    suggested ? [{ entityRef, placeRef: suggested.ref }] : [],
  );
  return (
    <Flex gap="4" align="center" style={{ flexWrap: 'wrap' }}>
      <Checkbox
        isSelected={chosen.length === devices.length}
        isIndeterminate={chosen.length > 0 && chosen.length < devices.length}
        isDisabled={placing.isBusy}
        onChange={isSelected =>
          select(
            devices.map(({ entityRef }) => entityRef),
            isSelected,
          )
        }
      >
        Select all
      </Checkbox>
      <Button
        size="small"
        isDisabled={!chosen.length || placing.isBusy}
        onPress={() => setOpen(chosen)}
      >
        {chosen.length
          ? `Set room of ${chosen.length} selected`
          : 'Set room of selected'}
      </Button>
      {suggestions.length > 0 && (
        <Button
          size="small"
          variant="secondary"
          isDisabled={placing.isBusy}
          onPress={() => placing.setPlaces(suggestions)}
        >
          {suggestions.length === 1
            ? 'Accept 1 suggestion'
            : `Accept all ${suggestions.length} suggestions`}
        </Button>
      )}
    </Flex>
  );
}

/** For one device: selects it or sets its room, and says what its vendor suggests. */
export function SetRoom(props: {
  device: ListedDevice;
  roomSetter: RoomSetter;
}) {
  const { device, roomSetter } = props;
  const { entityRef, item, name, suggested, vendor } = device;
  const { placing, select, selected, setOpen } = roomSetter;
  const roomHint = item?.roomHint;
  return (
    <Flex direction="column" gap="2" mt="4">
      {roomHint && (
        <Text variant="body-small" color="secondary">
          {suggested
            ? `Suggested room: ${suggested.title}`
            : `Its room at ${vendor}: ${roomHint}`}
        </Text>
      )}
      <Flex align="center" justify="between" gap="3">
        <Checkbox
          aria-label={`Select ${name}`}
          isSelected={selected.has(entityRef)}
          isDisabled={placing.isBusy}
          onChange={isSelected => select([entityRef], isSelected)}
        >
          Select
        </Checkbox>
        <Button
          size="small"
          variant="secondary"
          aria-label={`Set room of ${name}`}
          isDisabled={placing.isBusy}
          onPress={() => setOpen([device])}
        >
          Set room
        </Button>
      </Flex>
    </Flex>
  );
}
