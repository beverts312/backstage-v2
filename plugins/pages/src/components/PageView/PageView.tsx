import {
  Content,
  EmptyState,
  Link,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import {
  useApi,
  useRouteRef,
  useRouteRefParams,
} from '@backstage/frontend-plugin-api';
import { ResponseError } from '@backstage/errors';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Box, Flex, Text } from '@backstage/ui';
import { PageWithContent } from '@beverts312/backstage-plugin-pages-common';
import useAsync from 'react-use/esm/useAsync';
import { pagesApiRef } from '../../api';
import { PageContentView } from '../../content';
import { pageRouteRef, rootRouteRef } from '../../routes';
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

const PageDetails = ({ value }: { value: PageWithContent }) => {
  const { page, revision } = value;
  const draft = draftLabel(value);
  return (
    <Flex direction="column" gap="4">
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

/** The other pages, beside the one being read. */
const Sidebar = ({ currentId }: { currentId: string }) => {
  const { value, error } = usePages();
  if (error) {
    return (
      <Text variant="body-small" color="danger">
        Could not load the page tree.
      </Text>
    );
  }
  if (!value) {
    return null;
  }
  return <PageTree pages={value.pages} currentId={currentId} />;
};

/** A page's read view, at `/pages/:pageId`. */
export const PageView = () => {
  const { pageId } = useRouteRefParams(pageRouteRef);
  const pagesApi = useApi(pagesApiRef);
  const rootRoute = useRouteRef(rootRouteRef);
  const { value, loading, error } = useAsync(
    () => pagesApi.getPage(pageId),
    [pagesApi, pageId],
  );

  let body;
  if (
    error instanceof ResponseError &&
    (error.statusCode === 404 || error.statusCode === 400)
  ) {
    body = (
      <EmptyState
        missing="data"
        title="Page not found"
        description="This page does not exist, or you do not have access to it."
        action={<Link to={rootRoute?.() ?? '..'}>Back to all pages</Link>}
      />
    );
  } else if (error) {
    body = <ResponseErrorPanel error={error} />;
  } else if (loading || !value) {
    body = <Progress />;
  } else {
    body = <PageDetails value={value} />;
  }

  return (
    <Content>
      <Flex gap="6" align="start">
        <Box style={{ width: 260, flex: 'none' }}>
          <Sidebar currentId={pageId} />
        </Box>
        <Box style={{ flex: 1, minWidth: 0 }}>{body}</Box>
      </Flex>
    </Content>
  );
};
