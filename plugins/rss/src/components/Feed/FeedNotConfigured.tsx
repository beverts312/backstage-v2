import { Text } from '@backstage/ui';

/** Shown by the home page widget until `feed` is set in its config. */
export function FeedNotConfigured() {
  return (
    <Text color="secondary">
      Choose a feed by setting <code>feed</code> to a feed id in the{' '}
      <code>home-page-widget:rss/feed</code> config.
    </Text>
  );
}
