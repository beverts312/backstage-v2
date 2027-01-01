import { Content } from '@backstage/core-components';
import { identityApiRef, useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { Alert, Button, Flex, Skeleton, Text } from '@backstage/ui';
import { useMemo } from 'react';
import useAsync from 'react-use/esm/useAsync';
import {
  buildRelationshipGraph,
  getRelationshipSource,
} from '../relationshipGraph';
import { GraphFilters, useRelationshipFilters } from './RelationshipFilters';
import { RelationshipGraph } from './RelationshipGraph';

/** A graph of whom the user has relationships with, and whom those have. */
export function RelationshipsTab() {
  const catalogApi = useApi(catalogApiRef);
  const identityApi = useApi(identityApiRef);
  const { filters, setFilters } = useRelationshipFilters('relationships');
  const { types, toUser, expanded } = filters;
  const { value: source, error } = useAsync(async () => {
    const { userEntityRef } = await identityApi.getBackstageIdentity();
    return getRelationshipSource(userEntityRef, catalogApi);
  }, [catalogApi, identityApi]);
  const graph = useMemo(
    () => source && buildRelationshipGraph(source, filters),
    [source, filters],
  );

  let content = (
    <div role="status" aria-label="Loading">
      <Skeleton height={200} />
    </div>
  );
  if (error) {
    content = (
      <Alert
        status="danger"
        icon
        role="alert"
        title="Could not get the relationships"
        description={error.message}
      />
    );
  } else if (source?.people.size === 1) {
    content = (
      <Text color="secondary">
        There are no relationships of yours that you may see.
      </Text>
    );
  } else if (graph) {
    content = (
      <Flex direction="column" gap="4">
        <Text color="secondary">
          Your family is above, below and beside you, friends and others are on
          the left, and colleagues, service providers and clients on the right.
          Each arrow says what the person it points to is to the other. Press +
          on someone to also see whom they know.
        </Text>
        <GraphFilters filters={filters} onChange={setFilters} />
        {graph.edges.length > 0 ? (
          // Another one for other filters, so that it starts in the middle.
          <RelationshipGraph
            key={JSON.stringify([types, toUser])}
            graph={graph}
            onToggle={id =>
              setFilters({
                expanded: expanded.includes(id)
                  ? expanded.filter(other => other !== id)
                  : [...expanded, id],
              })
            }
          />
        ) : (
          <Flex align="center" gap="2">
            <Text color="secondary">No relationships match these filters.</Text>
            <Button
              variant="secondary"
              size="small"
              onPress={() => setFilters({ types: [], toUser: [] })}
            >
              Clear filters
            </Button>
          </Flex>
        )}
      </Flex>
    );
  }
  return <Content>{content}</Content>;
}
