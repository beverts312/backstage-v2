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
  OutdoorSpec,
  RoomSpec,
  getPlaceSpec,
} from '@beverts312/backstage-plugin-places-common';
import { ReactNode } from 'react';
import useAsync from 'react-use/lib/useAsync';
import {
  BuildingContents,
  getBuildingContents,
  getRoomContents,
} from '../../api';
import { FloorPlanProps } from '../FloorPlan';
import { InvalidPlace } from '../InvalidPlace';
import { PlanExtensions, PlanWithList } from './PlanWithList';
import { Switch } from './Switch';
import { useAllowedLayers } from './useAllowedLayers';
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

/** One of the plans of a building. */
interface BuildingView
  extends Pick<FloorPlanProps, 'items' | 'rooms' | 'building'> {
  id: string;
  title: string;
}

/**
 * Each floor with what is on none, and what is outdoors. Outdoors is apart, so
 * that a large yard doesn't make the floors small.
 */
function getViews(contents: BuildingContents, title: string): BuildingView[] {
  const { floors, elsewhere, outdoors } = contents;
  const views = floors.map(({ rooms, items, ...floor }) => ({
    ...floor,
    rooms: [...rooms, ...elsewhere.rooms],
    items: [...items, ...elsewhere.items],
  }));
  if (!outdoors) {
    return views;
  }
  if (!views.length && (elsewhere.rooms.length || elsewhere.items.length)) {
    views.push({ id: 'indoors', title: 'Indoors', ...elsewhere });
  }
  // A floor can have the same ID, and had it first.
  const taken = new Set(views.map(view => view.id));
  let id = 'outdoors';
  while (taken.has(id)) {
    id = `${id}-`;
  }
  return [
    ...views,
    {
      id,
      title: 'Outdoors',
      rooms: outdoors.places,
      building: { title, outlines: outdoors.building },
    },
  ];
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
      {contents => {
        const { elsewhere, misplaced } = contents;
        const views = getViews(contents, title);
        const roomParam = url.get('room');
        const isSelected = ({ ref }: { ref: string }) =>
          roomParam !== undefined && roomParamOf(ref, entity) === roomParam;
        const inUrl = views.find(({ id }) => id === url.get('floor'));
        // A room is on one floor, so it decides if both are in the URL. One
        // that is on none is on them all.
        const view =
          [...(inUrl ? [inUrl] : []), ...views].find(({ rooms }) =>
            rooms.some(isSelected),
          ) ??
          inUrl ??
          views[0];
        const rooms = view?.rooms ?? elsewhere.rooms;
        return (
          <Flex direction="column" gap="4">
            {misplaced.length > 0 && (
              <Alert
                status="warning"
                icon
                title="Some places are on a floor this building doesn't have"
                description={misplaced
                  .map(room => `${room.title} (${room.floor})`)
                  .join(', ')}
              />
            )}
            {views.length > 1 && (
              <Switch
                label="Floor"
                options={views}
                selected={view.id}
                onChange={id => url.replace({ floor: id, room: undefined })}
              />
            )}
            <PlanWithList
              // Another floor starts zoomed out.
              key={view?.id}
              label={view ? `${title}, ${view.title}` : title}
              rooms={rooms}
              items={view ? view.items : elsewhere.items}
              building={view?.building}
              {...extensions}
              selection={{
                selected: rooms.find(isSelected)?.ref,
                hrefOf: ref =>
                  url.hrefWith({
                    room: roomParamOf(ref, entity),
                    floor: view?.id,
                  }),
                onClose: () =>
                  url.replace({ room: undefined, floor: view?.id }),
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
  spec: RoomSpec | OutdoorSpec;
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

/**
 * The floor plans of a building, or of a room or outdoor place, and all that is
 * in it.
 */
export function PlacePlanContent(props: PlanExtensions) {
  const { entity } = useEntity();
  const layers = useAllowedLayers(props.layers);
  const extensions = { ...props, layers };
  const parsed = getPlaceSpec(entity);
  if (!parsed) {
    return null;
  }
  if (!parsed.success) {
    return <InvalidPlace errors={parsed.errors} />;
  }
  return parsed.data.type === 'building' ? (
    <BuildingPlan entity={entity} spec={parsed.data} extensions={extensions} />
  ) : (
    <RoomPlan entity={entity} spec={parsed.data} extensions={extensions} />
  );
}
