import { Link, Flex, Text } from '@backstage/ui';
import { FeedItem as FeedItemData } from '@beverts312/backstage-plugin-rss-common';

/**
 * Props for {@link FeedItem}.
 *
 * @public
 */
export interface FeedItemProps {
  item: FeedItemData;
  /** Show the item summary under the title. Defaults to true. */
  showSummary?: boolean;
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

function formatDate(iso: string | null | undefined): string | undefined {
  return iso ? dateFormat.format(new Date(iso)) : undefined;
}

/**
 * One feed item: a title linking to the source, when it was published and
 * by whom, and optionally its summary.
 *
 * The summary is HTML. The rss backend sanitizes it, so only render items
 * that came from the backend.
 *
 * @public
 */
export function FeedItem(props: FeedItemProps) {
  const { item, showSummary = true } = props;
  const meta = [formatDate(item.publishedAt), item.author]
    .filter(Boolean)
    .join(' · ');

  return (
    <li style={{ padding: '4px 0' }}>
      <Flex direction="column" gap="1">
        <Link href={item.link} target="_blank" rel="noopener noreferrer">
          {item.title}
        </Link>
        {meta && (
          <Text variant="body-small" color="secondary">
            {meta}
          </Text>
        )}
        {showSummary && item.summary && (
          <div
            className="rss-summary"
            style={{ fontSize: 'var(--bui-font-size-3)' }}
            // The backend sanitizes the summary down to a few inline tags.
            // eslint-disable-next-line react/no-danger
            dangerouslySetInnerHTML={{ __html: item.summary }}
          />
        )}
      </Flex>
    </li>
  );
}
