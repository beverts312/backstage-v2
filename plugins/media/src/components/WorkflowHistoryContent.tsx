import { stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import { useEntityPermission } from '@backstage/plugin-catalog-react/alpha';
import { Button, Flex, Skeleton, Text } from '@backstage/ui';
import { mediaAssetUpdatePermission } from '@beverts312/backstage-plugin-media-common';
import { useCallback } from 'react';
import { mediaApiRef } from '../api';
import { WorkflowRuns, useRuns } from './WorkflowRuns';

function History({ namespace, name }: { namespace?: string; name: string }) {
  const mediaApi = useApi(mediaApiRef);
  const getRuns = useCallback(
    (limit: number) =>
      mediaApi.getAssetWorkflowRuns({ namespace, name }, limit),
    [mediaApi, namespace, name],
  );
  const { list, error, isLoading, load, showMore } = useRuns(getRuns);
  return (
    <Flex direction="column" gap="4">
      <Flex justify="between" align="center" gap="4">
        <Text as="p" color="secondary">
          Every workflow that was run on this asset. To start one, go to its
          overview.
        </Text>
        <Button
          size="small"
          variant="secondary"
          onPress={load}
          isDisabled={isLoading}
        >
          Refresh
        </Button>
      </Flex>
      <WorkflowRuns
        list={list}
        error={error}
        hideAsset
        none="No workflows have been run on this asset yet."
        isLoading={isLoading}
        showMore={showMore}
      />
    </Flex>
  );
}

/**
 * Entity page tab with all runs of workflows for a media asset, for those who may edit it.
 *
 * @public
 */
export function WorkflowHistoryContent() {
  const { entity } = useEntity();
  const { allowed, loading } = useEntityPermission(mediaAssetUpdatePermission);
  const { namespace, name } = entity.metadata;
  if (loading) {
    return (
      <div role="status" aria-label="Loading">
        <Skeleton style={{ width: '100%', height: 160 }} />
      </div>
    );
  }
  if (!allowed) {
    return (
      <Text as="p">
        Only people who can edit this asset can see its workflow runs.
      </Text>
    );
  }
  // Another asset starts anew.
  return (
    <History
      key={stringifyEntityRef(entity)}
      namespace={namespace}
      name={name}
    />
  );
}
