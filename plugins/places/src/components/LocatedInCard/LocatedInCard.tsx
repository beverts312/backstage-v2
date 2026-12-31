import { stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  useEntity,
  useEntityRefLink,
} from '@backstage/plugin-catalog-react';
import {
  Alert,
  Card,
  CardBody,
  CardHeader,
  Flex,
  Link,
  Skeleton,
  Text,
} from '@backstage/ui';
import { Fragment } from 'react';
import useAsync from 'react-use/lib/useAsync';
import { EntityLocation, getLocations } from '../../api';
import { placesApiRef } from '@beverts312/backstage-plugin-places-react';
import { FloorPlan } from '../FloorPlan';
import { LayoutError } from '../LayoutError';
import { SetPlaceButton } from '../SetPlace';

function Location(props: { location: EntityLocation; entityRef: string }) {
  const { location, entityRef } = props;
  const { path, plan, isMissing, isPlaced } = location;
  let note: string | undefined;
  if (isMissing) {
    note = 'Not in the catalog';
  } else if (plan && !isPlaced) {
    note = plan.building
      ? 'Only the outdoor place is known'
      : 'Only the room is known';
  }
  return (
    <div>
      <Text as="p">
        {path.map(({ title, href }, i) => (
          <Fragment key={i}>
            {i > 0 && ' › '}
            {href ? <Link href={href}>{title}</Link> : title}
          </Fragment>
        ))}
      </Text>
      {note && (
        <Text as="p" variant="body-small" color="secondary">
          {note}
        </Text>
      )}
      {plan && (
        <div style={{ maxWidth: 480 }}>
          <FloorPlan
            {...plan}
            label={path.map(({ title }) => title).join(', ')}
            highlighted={[entityRef, location.ref]}
          />
        </div>
      )}
    </div>
  );
}

/** Where something is: the building, floor and room, and there on the plan. */
export function LocatedInCard() {
  const { entity } = useEntity();
  const catalogApi = useApi(catalogApiRef);
  const placesApi = useApi(placesApiRef);
  const hrefOf = useEntityRefLink();
  const { value: locations, error } = useAsync(
    () => getLocations({ catalogApi, placesApi }, entity, hrefOf),
    [catalogApi, placesApi, entity, hrefOf],
  );
  return (
    <Card>
      <CardHeader>
        <Flex align="center" justify="between">
          <Text as="h3" variant="title-x-small">
            Located in
          </Text>
          <SetPlaceButton label="Change" />
        </Flex>
      </CardHeader>
      <CardBody>
        {error && (
          <Alert
            status="danger"
            icon
            role="alert"
            title="Could not load where this is"
            description={error.message}
          />
        )}
        {!locations && !error && (
          <Skeleton
            width="100%"
            height={200}
            role="status"
            aria-label="Loading where this is"
          />
        )}
        <Flex direction="column" gap="6">
          <LayoutError
            error={
              locations?.find(({ layoutError }) => layoutError)?.layoutError
            }
          />
          {locations?.map(location => (
            <Location
              key={location.ref}
              location={location}
              entityRef={stringifyEntityRef(entity)}
            />
          ))}
        </Flex>
      </CardBody>
    </Card>
  );
}
