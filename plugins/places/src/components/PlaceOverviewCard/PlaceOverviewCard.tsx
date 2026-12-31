import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  EntityRefLink,
  catalogApiRef,
  useEntity,
} from '@backstage/plugin-catalog-react';
import {
  Alert,
  Card,
  CardBody,
  CardHeader,
  Link,
  Skeleton,
  Text,
} from '@backstage/ui';
import {
  BuildingSpec,
  OutdoorSpec,
  Point,
  RoomSpec,
  addressLines,
  getPlaceSpec,
} from '@beverts312/backstage-plugin-places-common';
import { ReactNode } from 'react';
import useAsync from 'react-use/lib/useAsync';
import { getParts, getRoomWithBuilding, measure } from '../../api';
import { placesApiRef } from '@beverts312/backstage-plugin-places-react';
import { InvalidPlace } from '../InvalidPlace';
import { LayoutError } from '../LayoutError';
import { formatArea, mapUrl } from './format';

/** Label and value. Those without a value are left out. */
type Row = [label: string, value: ReactNode];

function Rows(props: { rows: Row[] }) {
  return (
    <dl
      style={{
        display: 'grid',
        gridTemplateColumns: 'max-content 1fr',
        gap: '8px 16px',
        margin: 0,
      }}
    >
      {props.rows
        .filter(([, value]) => value !== undefined)
        .map(([label, value]) => (
          <div key={label} style={{ display: 'contents' }}>
            <dt>
              <Text variant="body-small" color="secondary">
                {label}
              </Text>
            </dt>
            <dd style={{ margin: 0, overflowWrap: 'anywhere' }}>
              <Text>{value}</Text>
            </dd>
          </div>
        ))}
    </dl>
  );
}

const loading = <Skeleton width={80} height={16} />;

function LoadError(props: { error?: Error; title: string }) {
  return props.error ? (
    <Alert
      status="danger"
      icon
      role="alert"
      title={props.title}
      description={props.error.message}
      mb="3"
    />
  ) : null;
}

function BuildingOverview(props: { entity: Entity; spec: BuildingSpec }) {
  const { entity, spec } = props;
  const catalogApi = useApi(catalogApiRef);
  const placesApi = useApi(placesApiRef);
  const { value: parts, error } = useAsync(
    () => getParts({ catalogApi, placesApi }, stringifyEntityRef(entity)),
    [catalogApi, placesApi, entity],
  );

  const rooms = parts?.rooms;
  const lines = spec.address ? addressLines(spec.address) : [];
  const outlines = (rooms ?? [])
    .map(room => room.spec.outline)
    .filter((outline): outline is Point[] => Boolean(outline));
  const unmeasured = (rooms ?? []).length - outlines.length;
  const pending = error ? undefined : loading;
  let area: ReactNode = pending;
  if (parts && rooms) {
    const { units } = measure(entity, spec, parts.layouts);
    area = outlines.length
      ? `${formatArea(outlines, units)}${
          unmeasured
            ? ` (${unmeasured} of ${rooms.length} rooms not measured)`
            : ''
        }`
      : undefined;
  }

  return (
    <>
      <LoadError error={error} title="Could not load the rooms" />
      <LayoutError error={parts?.layouts.error} />
      <Rows
        rows={[
          [
            'Address',
            spec.address && lines.length > 0 ? (
              <>
                {lines.map((line, i) => (
                  <span key={i} style={{ display: 'block' }}>
                    {line}
                  </span>
                ))}
                <Link href={mapUrl(spec.address)} target="_blank">
                  Open map
                </Link>
              </>
            ) : undefined,
          ],
          ['Category', spec.category],
          [
            'Floors',
            spec.floors.length
              ? spec.floors.map(({ id, title }) => title ?? id).join(', ')
              : undefined,
          ],
          ['Rooms', rooms ? rooms.length : pending],
          ['Area', area],
          [
            'Outdoors',
            parts?.outdoors.length
              ? parts.outdoors.map(({ title }) => title).join(', ')
              : undefined,
          ],
        ]}
      />
    </>
  );
}

function RoomOverview(props: { entity: Entity; spec: RoomSpec | OutdoorSpec }) {
  const { entity, spec } = props;
  const catalogApi = useApi(catalogApiRef);
  const placesApi = useApi(placesApiRef);
  const { value, loading: isLoading } = useAsync(
    () => getRoomWithBuilding({ catalogApi, placesApi }, entity, spec),
    [catalogApi, placesApi, entity],
  );
  const building = value?.building;
  const error = value?.buildingError;

  const floor = building?.floors.find(({ id }) => id === spec.floor);
  let floorTitle = floor?.title ?? spec.floor;
  if (building && spec.floor !== undefined && !floor) {
    floorTitle = `${spec.floor} (not in the building)`;
  }

  const outline = value?.spec.outline;
  let area: ReactNode = isLoading ? loading : undefined;
  if (outline && building) {
    // Its units are the building's.
    area = formatArea([outline], building.units);
  }

  return (
    <>
      <LoadError error={error} title="Could not load the building" />
      <LayoutError error={value?.layoutError} />
      <Rows
        rows={[
          [
            'Building',
            <>
              <EntityRefLink entityRef={spec.parent} />
              {!isLoading && !error && !building && ' (not in the catalog)'}
            </>,
          ],
          [spec.type === 'outdoor' ? 'Level with' : 'Floor', floorTitle],
          ['Category', spec.category],
          ['Area', area],
        ]}
      />
    </>
  );
}

const TITLES = {
  building: 'Building',
  room: 'Room',
  outdoor: 'Outdoor place',
};

/**
 * Where a building is and how big it is, or which building a room or outdoor
 * place is part of.
 */
export function PlaceOverviewCard() {
  const { entity } = useEntity();
  const parsed = getPlaceSpec(entity);
  if (!parsed) {
    return null;
  }
  let body = <></>;
  if (!parsed.success) {
    body = <InvalidPlace errors={parsed.errors} />;
  } else if (parsed.data.type === 'building') {
    body = <BuildingOverview entity={entity} spec={parsed.data} />;
  } else {
    body = <RoomOverview entity={entity} spec={parsed.data} />;
  }
  return (
    <Card>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          {parsed.success ? TITLES[parsed.data.type] : 'Place'}
        </Text>
      </CardHeader>
      <CardBody>{body}</CardBody>
    </Card>
  );
}
