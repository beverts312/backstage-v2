import {
  Content,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import { useApi, useAppSearchParams } from '@backstage/frontend-plugin-api';
import { Flex, Select, Text } from '@backstage/ui';
import useAsync from 'react-use/esm/useAsync';
import { rssApiRef } from '../../api';
import { Feed } from '../Feed';

const PAGE_ITEMS = 25;

/**
 * The feeds page: a picker for the configured feeds and the items of the
 * selected one. The selection is kept in the `feed` query parameter.
 *
 * @public
 */
export function FeedPage() {
  const api = useApi(rssApiRef);
  const [params, setParams] = useAppSearchParams();
  const {
    value: feeds,
    loading,
    error,
  } = useAsync(() => api.listFeeds(), [api]);

  if (error) {
    return (
      <Content>
        <ResponseErrorPanel error={error} />
      </Content>
    );
  }
  if (loading || !feeds) {
    return (
      <Content>
        <Progress />
      </Content>
    );
  }
  if (feeds.length === 0) {
    return (
      <Content>
        <Text color="secondary">
          No feeds are configured. Add feeds under <code>rss.feeds</code> in the
          app config.
        </Text>
      </Content>
    );
  }

  const requested = params.get('feed');
  const selected = feeds.find(feed => feed.id === requested) ?? feeds[0];

  return (
    <Content>
      <Flex direction="column" gap="4">
        {feeds.length > 1 && (
          <Select
            label="Feed"
            selectedKey={selected.id}
            onSelectionChange={key =>
              setParams(previous => {
                const next = new URLSearchParams(previous);
                next.set('feed', String(key));
                return next;
              })
            }
            options={feeds.map(feed => ({ id: feed.id, label: feed.title }))}
          />
        )}
        <Text as="h2" variant="title-small">
          {selected.title}
        </Text>
        <Feed feed={selected.id} count={PAGE_ITEMS} />
      </Flex>
    </Content>
  );
}
