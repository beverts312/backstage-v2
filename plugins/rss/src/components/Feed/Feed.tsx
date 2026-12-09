import { Progress, ResponseErrorPanel } from '@backstage/core-components';
import { useApi } from '@backstage/frontend-plugin-api';
import { Flex, Text } from '@backstage/ui';
import useAsync from 'react-use/esm/useAsync';
import { rssApiRef } from '../../api';
import { FeedList } from './FeedList';

/**
 * Props for {@link Feed}.
 *
 * @public
 */
export interface FeedProps {
  /** The `id` of a feed in `rss.feeds`. */
  feed: string;
  /** The most items to show. Defaults to 5. */
  count?: number;
  /** Show each item's summary. Defaults to true. */
  showSummaries?: boolean;
}

/**
 * The newest items of a configured feed, with loading and error states. When
 * the backend could not refresh the feed, the last items it has are shown with
 * a note.
 *
 * @public
 */
export function Feed(props: FeedProps) {
  const { feed, count = 5, showSummaries = true } = props;
  const api = useApi(rssApiRef);
  const { value, loading, error } = useAsync(
    () => api.listFeedItems(feed, { limit: count }),
    [api, feed, count],
  );

  if (error) {
    return <ResponseErrorPanel error={error} />;
  }
  if (loading || !value) {
    return <Progress />;
  }
  return (
    <Flex direction="column" gap="2">
      {value.stale && (
        <Text variant="body-small" color="secondary" role="status">
          Showing cached items; the feed could not be refreshed.
        </Text>
      )}
      <FeedList items={value.items} showSummaries={showSummaries} />
    </Flex>
  );
}
