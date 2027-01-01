import { Content } from '@backstage/core-components';
import { identityApiRef, useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { Alert, Flex, Skeleton, Text } from '@backstage/ui';
import useAsync from 'react-use/esm/useAsync';
import { getRelationshipGraph } from '../relationshipGraph';
import { RelationshipGraph } from './RelationshipGraph';

/** A graph of whom the user has relationships with, and whom those have. */
export function RelationshipsTab() {
  const catalogApi = useApi(catalogApiRef);
  const identityApi = useApi(identityApiRef);
  const { value: graph, error } = useAsync(async () => {
    const { userEntityRef } = await identityApi.getBackstageIdentity();
    return getRelationshipGraph(userEntityRef, catalogApi);
  }, [catalogApi, identityApi]);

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
  } else if (graph?.edges.length === 0) {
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
          the left, and colleagues on the right, each with whom they know. Each
          arrow says what the person it points to is to the other.
        </Text>
        <RelationshipGraph graph={graph} />
      </Flex>
    );
  }
  return <Content>{content}</Content>;
}
