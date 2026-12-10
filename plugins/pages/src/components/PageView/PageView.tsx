import { Content, Progress } from '@backstage/core-components';
import { useApi, useRouteRefParams } from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Box, Flex, Text } from '@backstage/ui';
import {
  Page,
  PageWithContent,
} from '@beverts312/backstage-plugin-pages-common';
import { useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { pagesApiRef } from '../../api';
import { PageContentView } from '../../content';
import { pageRouteRef } from '../../routes';
import { PageActions } from '../PageActions';
import { PageLoadError } from '../PageLoadError';
import { PageTree, usePages } from '../PageTree';

/** A timestamp as a short local date and time. */
export function formatTimestamp(timestamp: string) {
  return new Date(timestamp).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

const Field = ({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) => (
  <Flex direction="column" gap="1">
    <Text variant="body-small" weight="bold" color="secondary">
      {label}
    </Text>
    <div>{children}</div>
  </Flex>
);

/** Whether the user sees a draft, and of what kind. */
function draftLabel({ page, isDraft }: PageWithContent) {
  if (page.status === 'draft') {
    return 'Draft: not published';
  }
  return isDraft ? 'Draft: unpublished changes' : undefined;
}

const PageDetails = ({
  value,
  pages,
  onChanged,
}: {
  value: PageWithContent;
  pages: Page[];
  onChanged: () => void;
}) => {
  const { page, revision } = value;
  const draft = draftLabel(value);
  return (
    <Flex direction="column" gap="4">
      <Flex justify="between" align="start" gap="4">
        <Flex direction="column" gap="1">
          <Text as="h1" variant="title-large">
            {revision.title}
          </Text>
          {draft && (
            <Text variant="body-small" color="warning">
              {draft}
            </Text>
          )}
        </Flex>
        <PageActions page={page} pages={pages} onChanged={onChanged} />
      </Flex>
      <Flex gap="6">
        <Field label="Owner">
          <EntityRefLink entityRef={page.ownerRef} />
        </Field>
        {page.entityRef && (
          <Field label="Attached to">
            <EntityRefLink entityRef={page.entityRef} />
          </Field>
        )}
        <Field label="Last updated">
          <Text variant="body-medium">
            {formatTimestamp(revision.createdAt)}
          </Text>
        </Field>
      </Flex>
      <PageContentView content={revision.content} />
    </Flex>
  );
};

/** A page's read view, at `/pages/:pageId`. */
export const PageView = () => {
  const { pageId } = useRouteRefParams(pageRouteRef);
  const pagesApi = useApi(pagesApiRef);
  // Bumped when the page changes here, to load it and the tree again.
  const [version, setVersion] = useState(0);
  const { value, loading, error } = useAsync(
    () => pagesApi.getPage(pageId),
    [pagesApi, pageId, version],
  );
  const tree = usePages(version);

  let body;
  if (error) {
    body = <PageLoadError error={error} />;
  } else if (loading || !value) {
    body = <Progress />;
  } else {
    body = (
      <PageDetails
        value={value}
        pages={tree.value?.pages ?? []}
        onChanged={() => setVersion(v => v + 1)}
      />
    );
  }

  let sidebar = null;
  if (tree.error) {
    sidebar = (
      <Text variant="body-small" color="danger">
        Could not load the page tree.
      </Text>
    );
  } else if (tree.value) {
    sidebar = <PageTree pages={tree.value.pages} currentId={pageId} />;
  }

  return (
    <Content>
      <Flex gap="6" align="start">
        <Box style={{ width: 260, flex: 'none' }}>{sidebar}</Box>
        <Box style={{ flex: 1, minWidth: 0 }}>{body}</Box>
      </Flex>
    </Content>
  );
};
