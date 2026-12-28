import { Entity } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  entityPresentationSnapshot,
  useEntity,
  useEntityRefLink,
} from '@backstage/plugin-catalog-react';
import { Alert, Card, CardBody, Flex, Grid, Skeleton } from '@backstage/ui';
import {
  BuildingSpec,
  RoomSpec,
  getPlaceSpec,
} from '@beverts312/backstage-plugin-places-common';
import { PlanLayer } from '@beverts312/backstage-plugin-places-react';
import { ReactNode } from 'react';
import useAsync from 'react-use/lib/useAsync';
import { getBuildingContents, getRoomContents } from '../../api';
import { FloorPlan, FloorPlanList, FloorPlanProps } from '../FloorPlan';
import { InvalidPlace } from '../InvalidPlace';
import { Switch } from './Switch';
import { usePlanLayer } from './usePlanLayer';
import { useSearchParam } from './useSearchParam';

function PlanWithList(props: FloorPlanProps & { layers: PlanLayer[] }) {
  const { layers, ...plan } = props;
  const { layer, controls } = usePlanLayer(layers, plan);
  return (
    <Card>
      <CardBody>
        {controls}
        <Grid.Root columns={{ initial: '1', md: '3' }} gap="4">
          <Grid.Item colSpan={{ initial: '1', md: '2' }}>
            <FloorPlan {...plan} layer={layer} />
          </Grid.Item>
          <Grid.Item>
            <FloorPlanList
              {...plan}
              layer={layer}
              label={`Everything in ${plan.label}`}
            />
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

function BuildingPlan(props: {
  entity: Entity;
  spec: BuildingSpec;
  layers: PlanLayer[];
}) {
  const { entity, spec, layers } = props;
  const catalogApi = useApi(catalogApiRef);
  const hrefOf = useEntityRefLink();
  const [floorId, setFloor] = useSearchParam('floor');
  const state = useAsync(
    () => getBuildingContents(catalogApi, entity, spec, hrefOf),
    [catalogApi, entity, hrefOf],
  );
  const title = entityPresentationSnapshot(entity).primaryTitle;

  return (
    <Loaded state={state}>
      {({ floors, elsewhere, misplaced }) => {
        const floor = floors.find(({ id }) => id === floorId) ?? floors[0];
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
                onChange={setFloor}
              />
            )}
            <PlanWithList
              // Another floor starts zoomed out.
              key={floor?.id}
              label={floor ? `${title}, ${floor.title}` : title}
              rooms={[...(floor?.rooms ?? []), ...elsewhere.rooms]}
              items={[...(floor?.items ?? []), ...elsewhere.items]}
              layers={layers}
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
  layers: PlanLayer[];
}) {
  const { entity, spec, layers } = props;
  const catalogApi = useApi(catalogApiRef);
  const hrefOf = useEntityRefLink();
  const state = useAsync(
    () => getRoomContents(catalogApi, entity, spec, hrefOf),
    [catalogApi, entity, hrefOf],
  );
  return (
    <Loaded state={state}>
      {room => (
        <PlanWithList label={room.title} rooms={[room]} layers={layers} />
      )}
    </Loaded>
  );
}

/** The floor plans of a building, or of a room, and all that is in it. */
export function PlacePlanContent(props: { layers: PlanLayer[] }) {
  const { layers } = props;
  const { entity } = useEntity();
  const parsed = getPlaceSpec(entity);
  if (!parsed) {
    return null;
  }
  if (!parsed.success) {
    return <InvalidPlace errors={parsed.errors} />;
  }
  return parsed.data.type === 'building' ? (
    <BuildingPlan entity={entity} spec={parsed.data} layers={layers} />
  ) : (
    <RoomPlan entity={entity} spec={parsed.data} layers={layers} />
  );
}
