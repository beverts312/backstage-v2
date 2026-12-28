import {
  DEFAULT_NAMESPACE,
  Entity,
  parseEntityRef,
} from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  entityPresentationSnapshot,
  useEntity,
  useEntityRefLink,
} from '@backstage/plugin-catalog-react';
import { Alert, Flex, Skeleton } from '@backstage/ui';
import {
  BuildingSpec,
  RoomSpec,
  getPlaceSpec,
} from '@beverts312/backstage-plugin-places-common';
import { ReactNode } from 'react';
import useAsync from 'react-use/lib/useAsync';
import { getBuildingContents, getRoomContents } from '../../api';
import { InvalidPlace } from '../InvalidPlace';
import { PlanExtensions, PlanWithList } from './PlanWithList';
import { Switch } from './Switch';
import { useUrlState } from './useUrlState';

/**
 * How the URL names a room of a building: by its name, with the namespace if it
 * isn't the building's.
 */
function roomParamOf(ref: string, building: Entity): string {
  const { namespace, name } = parseEntityRef(ref);
  const own = building.metadata.namespace ?? DEFAULT_NAMESPACE;
  return namespace === own.toLocaleLowerCase('en-US')
    ? name
    : `${namespace}/${name}`;
}

function Loaded<T>(props: {
  state: { value?: T; error?: Error };
  children: (value: T) => ReactNode;
}) {
  const { value, error } = props.state;
  if (error) {
    return (
      <Alert
        status="danger"
        icon
        role="alert"
        title="Could not load the floor plan"
        description={error.message}
      />
    );
  }
  return value ? (
    <>{props.children(value)}</>
  ) : (
    <Skeleton
      width="100%"
      height={400}
      role="status"
      aria-label="Loading the floor plan"
    />
  );
}

function BuildingPlan(props: {
  entity: Entity;
  spec: BuildingSpec;
  extensions: PlanExtensions;
}) {
  const { entity, spec, extensions } = props;
  const catalogApi = useApi(catalogApiRef);
  const hrefOf = useEntityRefLink();
  const url = useUrlState();
  const state = useAsync(
    () => getBuildingContents(catalogApi, entity, spec, hrefOf),
    [catalogApi, entity, hrefOf],
  );
  const title = entityPresentationSnapshot(entity).primaryTitle;

  return (
    <Loaded state={state}>
      {({ floors, elsewhere, misplaced }) => {
        const roomParam = url.get('room');
        const isSelected = ({ ref }: { ref: string }) =>
          roomParam !== undefined && roomParamOf(ref, entity) === roomParam;
        // A room is on one floor, so it decides if both are in the URL.
        const floor =
          floors.find(({ rooms }) => rooms.some(isSelected)) ??
          floors.find(({ id }) => id === url.get('floor')) ??
          floors[0];
        const rooms = [...(floor?.rooms ?? []), ...elsewhere.rooms];
        return (
          <Flex direction="column" gap="4">
            {misplaced.length > 0 && (
              <Alert
                status="warning"
                icon
                title="Some rooms are on a floor this building doesn't have"
                description={misplaced
                  .map(room => `${room.title} (${room.floor})`)
                  .join(', ')}
              />
            )}
            {floors.length > 1 && (
              <Switch
                label="Floor"
                options={floors}
                selected={floor.id}
                onChange={id => url.replace({ floor: id, room: undefined })}
              />
            )}
            <PlanWithList
              // Another floor starts zoomed out.
              key={floor?.id}
              label={floor ? `${title}, ${floor.title}` : title}
              rooms={rooms}
              items={[...(floor?.items ?? []), ...elsewhere.items]}
              {...extensions}
              selection={{
                selected: rooms.find(isSelected)?.ref,
                hrefOf: ref =>
                  url.hrefWith({
                    room: roomParamOf(ref, entity),
                    floor: floor?.id,
                  }),
                onClose: () =>
                  url.replace({ room: undefined, floor: floor?.id }),
              }}
            />
          </Flex>
        );
      }}
    </Loaded>
  );
}

function RoomPlan(props: {
  entity: Entity;
  spec: RoomSpec;
  extensions: PlanExtensions;
}) {
  const { entity, spec, extensions } = props;
  const catalogApi = useApi(catalogApiRef);
  const hrefOf = useEntityRefLink();
  const state = useAsync(
    () => getRoomContents(catalogApi, entity, spec, hrefOf),
    [catalogApi, entity, hrefOf],
  );
  return (
    <Loaded state={state}>
      {room => (
        <PlanWithList label={room.title} rooms={[room]} {...extensions} />
      )}
    </Loaded>
  );
}

/** The floor plans of a building, or of a room, and all that is in it. */
export function PlacePlanContent(props: PlanExtensions) {
  const { entity } = useEntity();
  const parsed = getPlaceSpec(entity);
  if (!parsed) {
    return null;
  }
  if (!parsed.success) {
    return <InvalidPlace errors={parsed.errors} />;
  }
  return parsed.data.type === 'building' ? (
    <BuildingPlan entity={entity} spec={parsed.data} extensions={props} />
  ) : (
    <RoomPlan entity={entity} spec={parsed.data} extensions={props} />
  );
}
