import { stringifyEntityRef } from '@backstage/catalog-model';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  HueResourceList,
  HueResourceWithState,
  hueStateControlPermission,
} from '@beverts312/backstage-plugin-hue-common';
import {
  Device,
  stateOfLight,
  UseDevices,
} from '@beverts312/backstage-plugin-lights-react';
import { useMemo } from 'react';
import { HueControls } from './components/HueControls';
import { hasHueProblems, HueProblems } from './components/HueProblems';
import { HueResources, keyOf, useHueResources } from './useHueResources';

function typeOf({ type, product }: HueResourceWithState): string {
  if (type !== 'light') {
    return 'light-group';
  }
  // To a bridge, a smart plug is a light.
  return /plug/i.test(product?.name ?? '') ? 'plug' : 'light';
}

/** Lights with their rooms, and the rooms and zones that have lights. */
function toDevices(
  { bridges, items }: HueResourceList,
  entities: HueResources['entities'],
): Device[] {
  const rooms = items.filter(({ type }) => type === 'room');
  const titleOf = ({ name, bridge }: HueResourceWithState) =>
    bridges.length > 1 ? `${name} (${bridge})` : name;
  const roomOf = (item: HueResourceWithState) =>
    item.type === 'room'
      ? item
      : rooms.find(
          ({ bridge, lights }) =>
            item.type === 'light' &&
            bridge === item.bridge &&
            lights?.includes(item.resourceId),
        );
  return items
    .filter(
      ({ type, lights }) =>
        type === 'light' ||
        ((type === 'room' || type === 'zone') && lights?.length),
    )
    .map(item => {
      const room = roomOf(item);
      const entityRef = entities.get(keyOf(item));
      return {
        id: keyOf(item),
        name: item.type === 'room' ? `All of ${titleOf(item)}` : item.name,
        type: typeOf(item),
        room: room && titleOf(room),
        state: stateOfLight(item.state),
        entityRef: entityRef && stringifyEntityRef(entityRef),
        controls: (
          <HueControls target={item} initial={item} variant="compact" />
        ),
      };
    });
}

/** All lights, rooms and zones for the devices page. */
export const useHueListing: UseDevices = () => {
  const { list, error, entities } = useHueResources({ withStates: true });
  const { loading, allowed } = usePermission({
    permission: hueStateControlPermission,
  });
  return useMemo(
    () => ({
      devices: list && toDevices(list, entities),
      notice: hasHueProblems({ list, error }) ? (
        <HueProblems list={list} error={error} />
      ) : undefined,
      isReadOnly: !loading && !allowed,
    }),
    [list, error, entities, loading, allowed],
  );
};
