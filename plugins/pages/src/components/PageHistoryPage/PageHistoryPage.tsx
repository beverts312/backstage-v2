import {
  Content,
  EmptyState,
  Link,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Badge,
  Box,
  Button,
  Flex,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
} from '@backstage/ui';
import {
  Page,
  PageRevisionSummary,
} from '@beverts312/backstage-plugin-pages-common';
import { RiArrowLeftLine } from '@remixicon/react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import useAsync from 'react-use/esm/useAsync';
import { pagesApiRef } from '../../api';
import { PageContentView } from '../../content';
import {
  RestoreDialog,
  RevisionDiffView,
  diffRevisions,
  useRevisions,
} from '../../history';
import { historyRouteRef, pageRouteRef, revisionRouteRef } from '../../routes';
import { errorMessage } from '../PageActions/errorMessage';
import { PageLoadError, PageNotAllowed } from '../PageLoadError';
import { usePagePermissions } from '../../permissions';
import { formatTimestamp } from '../PageView';

/** Badges for what a revision is to its page. */
const RevisionBadges = ({
  page,
  revisionId,
}: {
  page: Page;
  revisionId: string;
}) => (
  <>
    {revisionId === page.publishedRevisionId && (
      <Badge size="small">Published</Badge>
    )}
    {revisionId === page.latestRevisionId &&
      revisionId !== page.publishedRevisionId && (
        <Badge size="small">Latest draft</Badge>
      )}
  </>
);

const RevisionList = ({
  page,
  revisions,
  selectedId,
}: {
  page: Page;
  revisions: ReturnType<typeof useRevisions>;
  selectedId: string;
}) => {
  const revisionRoute = useRouteRef(revisionRouteRef);
  return (
    <Flex direction="column" gap="2">
      <ol
        aria-label="Revisions"
        style={{ listStyle: 'none', margin: 0, padding: 0 }}
      >
        {revisions.items.map(revision => {
          const selected = revision.id === selectedId;
          return (
            <li
              key={revision.id}
              style={{
                padding: 'var(--bui-space-2) var(--bui-space-3)',
                borderLeft: `3px solid ${
                  selected ? 'var(--bui-fg-primary)' : 'transparent'
                }`,
              }}
            >
              <Flex direction="column" gap="1">
                <Flex gap="2" align="center" style={{ flexWrap: 'wrap' }}>
                  <Link
                    to={
                      revisionRoute?.({
                        pageId: page.id,
                        revisionId: revision.id,
                      }) ?? revision.id
                    }
                    aria-current={selected ? 'true' : undefined}
                    style={selected ? { fontWeight: 'bold' } : undefined}
                  >
                    {formatTimestamp(revision.createdAt, { seconds: true })}
                  </Link>
                  <RevisionBadges page={page} revisionId={revision.id} />
                </Flex>
                <Text variant="body-small" color="secondary">
                  <EntityRefLink
                    entityRef={revision.authorRef}
                    defaultKind="user"
                    hideIcon
                  />
                </Text>
                {revision.message && (
                  <Text variant="body-small">{revision.message}</Text>
                )}
              </Flex>
            </li>
          );
        })}
      </ol>
      {revisions.error && (
        <Alert
          status="danger"
          title={`Could not load revisions: ${errorMessage(revisions.error)}`}
        />
      )}
      {revisions.loading && <Progress />}
      {revisions.hasMore && !revisions.loading && (
        <Button variant="secondary" onPress={revisions.loadMore}>
          Load older revisions
        </Button>
      )}
    </Flex>
  );
};

const SelectedRevision = ({
  page,
  summary,
  previous,
  onRestore,
  onPublished,
  canPublish,
}: {
  page: Page;
  summary: PageRevisionSummary | undefined;
  previous: PageRevisionSummary | null | undefined;
  /** Whether the user may publish the page. */
  canPublish: boolean;
  onRestore: () => void;
  onPublished: () => void;
}) => {
  const pagesApi = useApi(pagesApiRef);
  const revisionId = summary?.id;
  const current = useAsync(
    async () =>
      revisionId ? pagesApi.getRevision(page.id, revisionId) : undefined,
    [pagesApi, page.id, revisionId],
  );
  const before = useAsync(
    async () => (previous ? pagesApi.getRevision(page.id, previous.id) : null),
    [pagesApi, page.id, previous?.id],
  );
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<Error>();

  if (current.error) {
    return <ResponseErrorPanel error={current.error} />;
  }
  if (!summary || !current.value) {
    return <Progress />;
  }
  const revision = current.value;

  const publish = async () => {
    setPublishing(true);
    setPublishError(undefined);
    try {
      await pagesApi.publishPage(page.id, revision.id);
      onPublished();
    } catch (e) {
      setPublishError(e as Error);
    } finally {
      setPublishing(false);
    }
  };

  let changes;
  if (before.error) {
    changes = <ResponseErrorPanel error={before.error} />;
  } else if (previous === undefined || before.loading) {
    changes = <Progress />;
  } else {
    changes = (
      <RevisionDiffView
        diff={diffRevisions(before.value ?? undefined, revision)}
      />
    );
  }

  return (
    <Flex direction="column" gap="4">
      <Flex
        justify="between"
        align="start"
        gap="4"
        style={{ flexWrap: 'wrap' }}
      >
        <Flex direction="column" gap="1">
          <Flex gap="2" align="center">
            <Text as="h2" variant="title-small">
              {formatTimestamp(revision.createdAt, { seconds: true })}
            </Text>
            <RevisionBadges page={page} revisionId={revision.id} />
          </Flex>
          <Text variant="body-small" color="secondary">
            By{' '}
            <EntityRefLink
              entityRef={revision.authorRef}
              defaultKind="user"
              hideIcon
            />
            {revision.message ? ` — ${revision.message}` : ''}
          </Text>
        </Flex>
        <Flex gap="2">
          {revision.id !== page.latestRevisionId && (
            <Button variant="secondary" onPress={onRestore}>
              Restore
            </Button>
          )}
          {canPublish && revision.id !== page.publishedRevisionId && (
            <Button onPress={publish} isPending={publishing}>
              Publish this revision
            </Button>
          )}
        </Flex>
      </Flex>
      {publishError && (
        <Alert
          status="danger"
          title={`Could not publish the revision: ${errorMessage(
            publishError,
          )}`}
        />
      )}
      <Tabs>
        <TabList>
          <Tab id="preview">Preview</Tab>
          <Tab id="changes">Changes</Tab>
        </TabList>
        <TabPanel id="preview">
          <Flex direction="column" gap="3">
            <Text as="h1" variant="title-large">
              {revision.title}
            </Text>
            <PageContentView content={revision.content} />
          </Flex>
        </TabPanel>
        <TabPanel id="changes">{changes}</TabPanel>
      </Tabs>
    </Flex>
  );
};

/**
 * A page's revisions, newest first, at `/pages/:pageId/history`. One
 * revision is shown at a time, by default the latest, with its changes from
 * the revision before it. Only users who may edit the page can see it.
 */
export const PageHistoryPage = () => {
  const { pageId = '', revisionId } = useParams();
  const pagesApi = useApi(pagesApiRef);
  const pageRoute = useRouteRef(pageRouteRef);
  const historyRoute = useRouteRef(historyRouteRef);
  const navigate = useNavigate();
  // Bumped when a revision is restored or published, to load it all again.
  const [version, setVersion] = useState(0);
  const [restoring, setRestoring] = useState(false);

  const pageState = useAsync(
    () => pagesApi.getPage(pageId),
    [pagesApi, pageId, version],
  );
  const page = pageState.value?.page;
  const selectedId = revisionId ?? page?.latestRevisionId;
  const revisions = useRevisions(pageId, selectedId, version);
  const summary = revisions.items.find(item => item.id === selectedId);
  const permissions = usePagePermissions(pageId, pageState.value);

  let body;
  if (pageState.error) {
    body = <PageLoadError error={pageState.error} />;
  } else if (!page || !selectedId || permissions.loading) {
    body = <Progress />;
  } else if (!permissions.canUpdate) {
    body = (
      <PageNotAllowed
        pageId={pageId}
        title="You can't see this page's history"
      />
    );
  } else {
    body = (
      <Flex direction="column" gap="4">
        <Flex direction="column" gap="1">
          <Link to={pageRoute?.({ pageId }) ?? '..'}>
            <Flex gap="1" align="center">
              <RiArrowLeftLine size={16} aria-hidden />
              {page.title}
            </Flex>
          </Link>
          <Text as="h1" variant="title-large">
            History
          </Text>
        </Flex>
        <Flex gap="6" align="start">
          <Box style={{ width: 300, flex: 'none' }}>
            <RevisionList
              page={page}
              revisions={revisions}
              selectedId={selectedId}
            />
          </Box>
          <Box style={{ flex: 1, minWidth: 0 }}>
            {!summary && !revisions.loading && !revisions.hasMore ? (
              <EmptyState
                missing="data"
                title="Revision not found"
                description="This page has no such revision."
              />
            ) : (
              <SelectedRevision
                key={selectedId}
                page={page}
                summary={summary}
                previous={revisions.previous}
                canPublish={permissions.canPublish}
                onRestore={() => setRestoring(true)}
                onPublished={() => setVersion(v => v + 1)}
              />
            )}
          </Box>
        </Flex>
        {summary && (
          <RestoreDialog
            revision={summary}
            isOpen={restoring}
            onOpenChange={setRestoring}
            onRestored={() => {
              // Show the new revision, which is now the latest.
              navigate(historyRoute?.({ pageId }) ?? '.');
              setVersion(v => v + 1);
            }}
          />
        )}
      </Flex>
    );
  }

  return <Content>{body}</Content>;
};
