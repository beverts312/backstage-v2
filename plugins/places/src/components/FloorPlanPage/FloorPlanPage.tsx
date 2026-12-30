import {
  DEFAULT_NAMESPACE,
  Entity,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  EntityProvider,
  catalogApiRef,
  entityPresentationSnapshot,
  useEntityRefLink,
} from '@backstage/plugin-catalog-react';
import { Alert, Container, Flex, Link, Skeleton, Text } from '@backstage/ui';
import { PLACE_KIND } from '@beverts312/backstage-plugin-places-common';
import useAsync from 'react-use/lib/useAsync';
import { PlacePlanContent } from '../PlacePlanContent';
import { Switch } from '../PlacePlanContent/Switch';
import { useUrlState } from '../PlacePlanContent/useUrlState';

/** How the URL names a building: with its namespace, unless that is the default. */
function paramOf({ metadata: { name, namespace } }: Entity): string {
  return !namespace || namespace === DEFAULT_NAMESPACE
    ? name
    : `${namespace}/${name}`;
}

const titleOf = (entity: Entity) =>
  entityPresentationSnapshot(entity).primaryTitle;

function Buildings({ buildings }: { buildings: Entity[] }) {
  const url = useUrlState();
  const hrefOf = useEntityRefLink();
  const building =
    buildings.find(entity => paramOf(entity) === url.get('building')) ??
    buildings[0];
  if (!building) {
    return (
      <Text as="p" color="secondary">
        There are no buildings in the catalog yet.
      </Text>
    );
  }
  const ref = stringifyEntityRef(building);
  return (
    <Flex direction="column" gap="4">
      <Flex align="center" gap="4" style={{ flexWrap: 'wrap' }}>
        {buildings.length > 1 && (
          <Switch
            label="Building"
            options={buildings.map(entity => ({
              id: paramOf(entity),
              title: titleOf(entity),
            }))}
            selected={paramOf(building)}
            onChange={id =>
              // The others are of the building that was on show.
              url.replace({
                building: id,
                floor: undefined,
                room: undefined,
                version: undefined,
              })
            }
          />
        )}
        <Link href={hrefOf(ref)}>Open {titleOf(building)}</Link>
      </Flex>
      <EntityProvider key={ref} entity={building}>
        <PlacePlanContent />
      </EntityProvider>
    </Flex>
  );
}

/** The floor plans of every building, one at a time. */
export function FloorPlanPage() {
  const catalogApi = useApi(catalogApiRef);
  const { value: buildings, error } = useAsync(async () => {
    const { items } = await catalogApi.getEntities({
      filter: { kind: PLACE_KIND, 'spec.type': 'building' },
    });
    return items.sort((a, b) => titleOf(a).localeCompare(titleOf(b)));
  }, [catalogApi]);
  return (
    <Container>
      {error && (
        <Alert
          status="danger"
          icon
          role="alert"
          title="Could not load the buildings"
          description={error.message}
        />
      )}
      {buildings && <Buildings buildings={buildings} />}
      {!buildings && !error && (
        <Skeleton
          width="100%"
          height={400}
          role="status"
          aria-label="Loading the buildings"
        />
      )}
    </Container>
  );
}
