import {
  Content,
  EmptyState,
  Progress,
  ResponseErrorPanel,
  WarningPanel,
} from '@backstage/core-components';
import { Flex, Text } from '@backstage/ui';
import { MAX_TREE_PAGES, PageTree, usePages } from '../PageTree';

/** All the pages the user may see, as a tree, at `/pages`. */
export const PagesIndexPage = () => {
  const { value, loading, error } = usePages();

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
        description="Pages you create or that are shared with you will appear here."
      />
    );
  } else {
    body = (
      <Flex direction="column" gap="3">
        <Text as="h1" variant="title-large">
          Pages
        </Text>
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

  return <Content>{body}</Content>;
};
