import { Content } from '@backstage/core-components';
import { useApi } from '@backstage/frontend-plugin-api';
import { Button, Flex, Text } from '@backstage/ui';
import { useCallback } from 'react';
import { mediaApiRef } from '../api';
import { WorkflowRuns, useRuns } from './WorkflowRuns';

/** The latest workflow runs, for all assets that the user may edit. */
export function WorkflowRunsTab() {
  const mediaApi = useApi(mediaApiRef);
  const getRuns = useCallback(
    (limit: number) => mediaApi.getWorkflowRuns(limit),
    [mediaApi],
  );
  const { list, error, isLoading, load, showMore } = useRuns(getRuns);
  return (
    <Content>
      <Flex direction="column" gap="4">
        <Flex justify="between" align="center" gap="4">
          <Text as="p" color="secondary">
            The latest runs for assets that you can edit. To start one, open an
            asset.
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
          none="There are no runs yet for assets that you can edit."
          isLoading={isLoading}
          showMore={showMore}
        />
      </Flex>
    </Content>
  );
}
