import {
  Content,
  EmptyState,
  Progress,
  ResponseErrorPanel,
  WarningPanel,
} from '@backstage/core-components';
import { Button, Flex, Text } from '@backstage/ui';
import { RiAddLine } from '@remixicon/react';
import { useState } from 'react';
import { NewPageDialog } from '../PageActions';
import { MAX_TREE_PAGES, PageTree, usePages } from '../PageTree';
import { useCreatePermission } from '../../permissions';

/** All the pages the user may see, as a tree, at `/pages`. */
export const PagesIndexPage = () => {
  const { value, loading, error } = usePages();
  const [creating, setCreating] = useState(false);
  const { canCreate } = useCreatePermission();
  const newPage = canCreate && (
    <Button iconStart={<RiAddLine />} onPress={() => setCreating(true)}>
      New page
    </Button>
  );

  let body;
  if (error) {
    body = <ResponseErrorPanel error={error} />;
  } else if (loading || !value) {
    body = <Progress />;
  } else if (value.pages.length === 0) {
    body = (
      <EmptyState
        missing="content"
        title="No pages yet"
        description={
          canCreate
            ? 'Pages you create or that are shared with you will appear here.'
            : 'Pages shared with you will appear here.'
        }
        action={newPage || undefined}
      />
    );
  } else {
    body = (
      <Flex direction="column" gap="3">
        <Flex justify="between" align="center">
          <Text as="h1" variant="title-large">
            Pages
          </Text>
          {newPage}
        </Flex>
        {value.truncated && (
          <WarningPanel
            severity="info"
            title={`Showing the first ${MAX_TREE_PAGES} pages`}
          />
        )}
        <PageTree pages={value.pages} />
      </Flex>
    );
  }

  return (
    <Content>
      {body}
      <NewPageDialog
        isOpen={creating}
        onOpenChange={setCreating}
        pages={value?.pages ?? []}
      />
    </Content>
  );
};
