import { stringifyEntityRef } from '@backstage/catalog-model';
import { useRouteRef } from '@backstage/frontend-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import {
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  Link,
  Text,
} from '@backstage/ui';
import { useMemo } from 'react';
import { useResourceGraph } from '../../graph/useResourceGraph';
import { diagramRouteRef } from '../../routes';
import { Diagram } from '../diagram';
import { MAX_NEIGHBORS, buildNeighborhood } from './neighborhoodModel';

/** Enough for each row to be readable, within what suits a card. */
const heightFor = (rows: number) =>
  Math.min(Math.max(rows * 80 + 40, 160), 480);

/** What is right next to an entity, as a small diagram. */
export function NeighborhoodCard() {
  const { entity } = useEntity();
  const rootRef = stringifyEntityRef(entity);
  // Not set when the diagram tab is turned off.
  const diagramLink = useRouteRef(diagramRouteRef);
  const { graph, loading, error } = useResourceGraph(entity, { depth: 1 });
  const neighborhood = useMemo(
    () =>
      // Not the one of the entity that was shown before.
      graph?.nodes[0].ref === rootRef
        ? buildNeighborhood(graph, rootRef)
        : undefined,
    [graph, rootRef],
  );

  // Like the other cards, not there without anything to show.
  if (!error && !loading && !neighborhood?.total) {
    return null;
  }
  const name = entity.metadata.title ?? entity.metadata.name;
  return (
    <Card>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          Neighborhood
        </Text>
      </CardHeader>
      <CardBody>
        {error && (
          <Text color="danger">
            Failed to load the neighborhood: {error.message}
          </Text>
        )}
        {!error && !neighborhood && <Text color="secondary">Loading…</Text>}
        {!error && !!neighborhood?.total && (
          <Diagram
            label={`Neighborhood of ${name}`}
            model={neighborhood.model}
            rootId={rootRef}
            height={heightFor(neighborhood.rows)}
            compact
          />
        )}
        {!error && neighborhood && neighborhood.total > MAX_NEIGHBORS && (
          <Text color="secondary">
            {MAX_NEIGHBORS} of {neighborhood.total} are shown.
          </Text>
        )}
      </CardBody>
      {diagramLink && (
        <CardFooter>
          <Link href={diagramLink()}>Open full diagram</Link>
        </CardFooter>
      )}
    </Card>
  );
}
