import { Progress, ResponseErrorPanel } from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Flex, Link, Text } from '@backstage/ui';
import useAsync from 'react-use/esm/useAsync';
import { pagesApiRef } from '../../api';
import { pageRouteRef } from '../../routes';

/**
 * Props for {@link PagesFeed}.
 *
 * @public
 */
export interface PagesFeedProps {
  /** Only pages with these labels. */
  labels: string[];
  /** Whether pages need any or all of the labels. Defaults to `any`. */
  match?: 'any' | 'all';
  /** The most pages to show. Defaults to 5. */
  count?: number;
  /** Show each page's owner. Defaults to true. */
  showOwner?: boolean;
  /** Show when each page was published. Defaults to true. */
  showDate?: boolean;
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

/**
 * The most recently published pages that carry labels, with loading, empty
 * and error states. Pages that were never published are left out.
 *
 * @public
 */
export function PagesFeed(props: PagesFeedProps) {
  const { labels, match, count = 5, showOwner = true, showDate = true } = props;
  const api = useApi(pagesApiRef);
  const pageRoute = useRouteRef(pageRouteRef);
  const key = labels.join(',');
  const { value, loading, error } = useAsync(
    () =>
      api.listPages({
        labels,
        match,
        sort: 'published',
        status: 'published',
        limit: count,
      }),
    // `labels` changes identity on every render; its content is `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api, key, match, count],
  );

  if (error) {
    return <ResponseErrorPanel error={error} />;
  }
  if (loading || !value) {
    return <Progress />;
  }
  if (value.items.length === 0) {
    return <Text color="secondary">No pages to show yet</Text>;
  }
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {value.items.map(page => (
        <li key={page.id} style={{ padding: '4px 0' }}>
          <Flex direction="column" gap="1">
            <Link
              href={pageRoute?.({ pageId: page.id }) ?? `/pages/${page.id}`}
            >
              {page.title}
            </Link>
            {(showDate || showOwner) && (
              <Text variant="body-small" color="secondary" as="div">
                {showDate && page.publishedAt && (
                  <span>{dateFormat.format(new Date(page.publishedAt))}</span>
                )}
                {showDate && page.publishedAt && showOwner && ' · '}
                {showOwner && <EntityRefLink entityRef={page.ownerRef} />}
              </Text>
            )}
          </Flex>
        </li>
      ))}
    </ul>
  );
}

/** Shown in place of the feed until the widget has labels to show. */
export function PagesFeedNotConfigured() {
  return (
    <Text color="secondary">
      Set <code>labels</code> in this widget&apos;s config to choose which pages
      appear.
    </Text>
  );
}
