import { Entity } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  entityPresentationSnapshot,
  useEntity,
  useEntityRefLink,
} from '@backstage/plugin-catalog-react';
import {
  Alert,
  Card,
  CardBody,
  Flex,
  Grid,
  Skeleton,
  ToggleButton,
  ToggleButtonGroup,
} from '@backstage/ui';
import {
  BuildingSpec,
  RoomSpec,
  getPlaceSpec,
} from '@beverts312/backstage-plugin-places-common';
import { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import useAsync from 'react-use/lib/useAsync';
import { getBuildingContents, getRoomContents } from '../../api';
import { FloorPlan, FloorPlanList, FloorPlanProps } from '../FloorPlan';
import { InvalidPlace } from '../InvalidPlace';

const FLOOR_PARAM = 'floor';

function PlanWithList(props: FloorPlanProps) {
  return (
    <Card>
      <CardBody>
        <Grid.Root columns={{ initial: '1', md: '3' }} gap="4">
          <Grid.Item colSpan={{ initial: '1', md: '2' }}>
            <FloorPlan {...props} />
          </Grid.Item>
          <Grid.Item>
            <FloorPlanList {...props} label={`Everything in ${props.label}`} />
          </Grid.Item>
        </Grid.Root>
      </CardBody>
    </Card>
  );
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

function BuildingPlan(props: { entity: Entity; spec: BuildingSpec }) {
  const { entity, spec } = props;
  const catalogApi = useApi(catalogApiRef);
  const hrefOf = useEntityRefLink();
  const [searchParams, setSearchParams] = useSearchParams();
  const state = useAsync(
    () => getBuildingContents(catalogApi, entity, spec, hrefOf),
    [catalogApi, entity, hrefOf],
  );
  const title = entityPresentationSnapshot(entity).primaryTitle;

  return (
    <Loaded state={state}>
      {({ floors, elsewhere, misplaced }) => {
        const floor =
          floors.find(({ id }) => id === searchParams.get(FLOOR_PARAM)) ??
          floors[0];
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
              <div style={{ maxWidth: '100%', overflowX: 'auto' }}>
                <ToggleButtonGroup
                  aria-label="Floor"
                  selectionMode="single"
                  disallowEmptySelection
                  selectedKeys={[floor.id]}
                  onSelectionChange={keys => {
                    const [id] = keys;
                    setSearchParams(
                      current => {
                        const next = new URLSearchParams(current);
                        next.set(FLOOR_PARAM, String(id));
                        return next;
                      },
                      { replace: true },
                    );
                  }}
                >
                  {floors.map(({ id, title: floorTitle }) => (
                    <ToggleButton key={id} id={id}>
                      {floorTitle}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </div>
            )}
            <PlanWithList
              // Another floor starts zoomed out.
              key={floor?.id}
              label={floor ? `${title}, ${floor.title}` : title}
              rooms={[...(floor?.rooms ?? []), ...elsewhere.rooms]}
              items={[...(floor?.items ?? []), ...elsewhere.items]}
            />
          </Flex>
        );
      }}
    </Loaded>
  );
}

function RoomPlan(props: { entity: Entity; spec: RoomSpec }) {
  const { entity, spec } = props;
  const catalogApi = useApi(catalogApiRef);
  const hrefOf = useEntityRefLink();
  const state = useAsync(
    () => getRoomContents(catalogApi, entity, spec, hrefOf),
    [catalogApi, entity, hrefOf],
  );
  return (
    <Loaded state={state}>
      {room => <PlanWithList label={room.title} rooms={[room]} />}
    </Loaded>
  );
}

/** The floor plans of a building, or of a room, and all that is in it. */
export function PlacePlanContent() {
  const { entity } = useEntity();
  const parsed = getPlaceSpec(entity);
  if (!parsed) {
    return null;
  }
  if (!parsed.success) {
    return <InvalidPlace errors={parsed.errors} />;
  }
  return parsed.data.type === 'building' ? (
    <BuildingPlan entity={entity} spec={parsed.data} />
  ) : (
    <RoomPlan entity={entity} spec={parsed.data} />
  );
}
