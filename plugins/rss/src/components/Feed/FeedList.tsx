import { Text } from '@backstage/ui';
import { FeedItem as FeedItemData } from '@beverts312/backstage-plugin-rss-common';
import { FeedItem } from './FeedItem';

/**
 * Props for {@link FeedList}.
 *
 * @public
 */
export interface FeedListProps {
  items: FeedItemData[];
  /** Show each item's summary. Defaults to true. */
  showSummaries?: boolean;
  /** Shown when there are no items. */
  emptyMessage?: string;
}

/**
 * A list of feed items.
 *
 * @public
 */
export function FeedList(props: FeedListProps) {
  const { items, showSummaries = true, emptyMessage } = props;
  if (items.length === 0) {
    return (
      <Text color="secondary">{emptyMessage ?? 'No items in this feed'}</Text>
    );
  }
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {items.map(item => (
        <FeedItem key={item.link} item={item} showSummary={showSummaries} />
      ))}
    </ul>
  );
}
