import { Content, Progress } from '@backstage/core-components';
import { useApi, useRouteRefParams } from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Badge, Box, Flex, Text } from '@backstage/ui';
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

/**
 * A timestamp as a local date and time. With `seconds`, revisions saved
 * moments apart, as autosave does, can be told apart.
 */
export function formatTimestamp(
  timestamp: string,
  { seconds = false }: { seconds?: boolean } = {},
) {
  return new Date(timestamp).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: seconds ? 'medium' : 'short',
  });
}

const Field = ({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) => (
  <Flex gap="1" align="center">
    <Text variant="body-small" weight="bold" color="secondary">
      {label}:
    </Text>
    <Text variant="body-small" as="span">
      {children}
    </Text>
  </Flex>
);

/** Where the page stands with its readers. */
export function pageStatusLabel(value: PageWithContent) {
  if (value.page.status === 'draft') {
    return 'Draft';
  }
  return value.isDraft ? 'Unpublished changes' : 'Published';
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
  return (
    <Flex direction="column" gap="4">
      <Flex
        justify="between"
        align="center"
        gap="4"
        style={{ flexWrap: 'wrap' }}
      >
        <Flex
          align="center"
          gap="4"
          style={{ flex: '1 1 20rem', flexWrap: 'wrap' }}
        >
          <Text as="h1" variant="title-large">
            {revision.title}
          </Text>
          <Flex gap="1">
            <Badge size="small">{pageStatusLabel(value)}</Badge>
            {page.visibility === 'restricted' && (
              <Badge size="small">Restricted</Badge>
            )}
            {page.labels.map(label => (
              <Badge key={label} size="small">
                {label}
              </Badge>
            ))}
          </Flex>
          <Flex gap="4" align="center" style={{ flexWrap: 'wrap' }}>
            <Field label="Owner">
              <EntityRefLink entityRef={page.ownerRef} />
            </Field>
            {page.entityRef && (
              <Field label="Attached to">
                <EntityRefLink entityRef={page.entityRef} />
              </Field>
            )}
            <Field label="Last updated">
              {formatTimestamp(revision.createdAt)}
            </Field>
          </Flex>
        </Flex>
        <PageActions value={value} pages={pages} onChanged={onChanged} />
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
