import {
  Content,
  EmptyState,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import { useApi, useAppSearchParams } from '@backstage/frontend-plugin-api';
import {
  Button,
  Flex,
  Select,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
} from '@backstage/ui';
import { ChangeRequestStatus } from '@beverts312/backstage-plugin-glossary-common';
import useAsync from 'react-use/esm/useAsync';
import { ListChangeRequestsQuery, glossaryApiRef } from '../../api';
import { STATUS_LABELS } from '../ChangeRequestPage/ChangeRequestPage';
import { useUserEntityRef } from '../usePermissions';
import { ChangeRequestRow } from './ChangeRequestRow';

/** How many change requests a page of the list shows. */
export const REVIEWS_PAGE_SIZE = 25;

type ReviewsTab = 'review' | 'mine';

const STATUS_OPTIONS = [
  ...(Object.keys(STATUS_LABELS) as ChangeRequestStatus[]).map(status => ({
    id: status,
    label: STATUS_LABELS[status],
  })),
  { id: 'any', label: 'Any status' },
];

const RequestList = ({
  query,
  page,
  onPage,
  showAuthor,
  empty,
}: {
  query: ListChangeRequestsQuery | undefined;
  page: number;
  onPage(page: number): void;
  showAuthor: boolean;
  empty: { title: string; description: string };
}) => {
  const glossaryApi = useApi(glossaryApiRef);
  const { value, loading, error } = useAsync(
    async () =>
      query
        ? glossaryApi.listChangeRequests({
            ...query,
            limit: REVIEWS_PAGE_SIZE,
            offset: page * REVIEWS_PAGE_SIZE,
          })
        : undefined,
    [glossaryApi, JSON.stringify(query), page],
  );

  if (error) {
    return <ResponseErrorPanel error={error} />;
  }
  if (loading || !value) {
    return <Progress />;
  }
  if (value.items.length === 0) {
    return <EmptyState missing="data" {...empty} />;
  }
  const first = page * REVIEWS_PAGE_SIZE + 1;
  const last = page * REVIEWS_PAGE_SIZE + value.items.length;
  return (
    <Flex direction="column" gap="3">
      <Text variant="body-small" color="secondary">
        {value.totalCount === 1
          ? '1 change request'
          : `Showing ${first}–${last} of ${value.totalCount} change requests`}
      </Text>
      <Flex direction="column" gap="2" role="list" aria-label="Change requests">
        {value.items.map(request => (
          <div role="listitem" key={request.id}>
            <ChangeRequestRow request={request} showAuthor={showAuthor} />
          </div>
        ))}
      </Flex>
      {value.totalCount > REVIEWS_PAGE_SIZE && (
        <Flex gap="2" justify="end">
          <Button
            variant="secondary"
            isDisabled={page === 0}
            onPress={() => onPage(page - 1)}
          >
            Previous
          </Button>
          <Button
            variant="secondary"
            isDisabled={last >= value.totalCount}
            onPress={() => onPage(page + 1)}
          >
            Next
          </Button>
        </Flex>
      )}
    </Flex>
  );
};

/**
 * The review inbox at `/glossary/reviews`: open requests the user may
 * review, and the user's own proposals. The tab, status filter and page are
 * kept in the URL.
 */
export const ReviewsPage = () => {
  const userEntityRef = useUserEntityRef();
  const [params, setParams] = useAppSearchParams();
  const tab: ReviewsTab = params.get('tab') === 'mine' ? 'mine' : 'review';
  const status = params.get('status') ?? 'open';
  const page = Math.max(0, Number(params.get('page') ?? 0) || 0);

  const update = (changes: Record<string, string | undefined>) => {
    setParams(
      current => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(changes)) {
          if (value) {
            next.set(key, value);
          } else {
            next.delete(key);
          }
        }
        if (!('page' in changes)) {
          next.delete('page');
        }
        return next;
      },
      { replace: true },
    );
  };
  const onPage = (p: number) => update({ page: p ? String(p) : undefined });

  return (
    <Content>
      <Flex direction="column" gap="4">
        <Text as="h1" variant="title-large">
          Reviews
        </Text>
        <Tabs
          selectedKey={tab}
          onSelectionChange={key =>
            update({
              tab: key === 'mine' ? 'mine' : undefined,
              status: undefined,
            })
          }
        >
          <TabList aria-label="Change requests">
            <Tab id="review">Awaiting my review</Tab>
            <Tab id="mine">My proposals</Tab>
          </TabList>
          <TabPanel id="review">
            <RequestList
              query={{ reviewable: true }}
              page={page}
              onPage={onPage}
              showAuthor
              empty={{
                title: 'Nothing to review',
                description:
                  'Suggestions for terms you own, or new terms if you are a glossary admin, appear here.',
              }}
            />
          </TabPanel>
          <TabPanel id="mine">
            <Flex direction="column" gap="3">
              <Select
                label="Status"
                selectedKey={status}
                onSelectionChange={key =>
                  update({
                    status: key && key !== 'open' ? String(key) : undefined,
                  })
                }
                options={STATUS_OPTIONS}
                style={{ maxWidth: 240 }}
              />
              <RequestList
                query={
                  userEntityRef
                    ? {
                        authorRef: userEntityRef,
                        status:
                          status === 'any'
                            ? undefined
                            : (status as ChangeRequestStatus),
                      }
                    : undefined
                }
                page={page}
                onPage={onPage}
                showAuthor={false}
                empty={{
                  title:
                    status === 'any'
                      ? 'You have not suggested any changes'
                      : `No ${STATUS_LABELS[
                          status as ChangeRequestStatus
                        ]?.toLocaleLowerCase('en-US')} suggestions`,
                  description:
                    'Suggest an edit from a term’s page, or propose a new term from the glossary.',
                }}
              />
            </Flex>
          </TabPanel>
        </Tabs>
      </Flex>
    </Content>
  );
};
