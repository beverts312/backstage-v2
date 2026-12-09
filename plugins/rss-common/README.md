# @beverts312/backstage-plugin-rss-common

Shared contract for the RSS plugin, used by `@beverts312/backstage-plugin-rss`
(frontend) and `@beverts312/backstage-plugin-rss-backend`.

## Exports

- **Constants** (`constants.ts`): `RSS_PLUGIN_ID`, `MAX_ITEMS` (50) and
  `DEFAULT_ITEMS` (10).
- **API types and client** (`schema/openapi/generated`): `Feed`, `FeedItem`,
  `FeedItems`, … and `DefaultApiClient`, generated from the spec in
  `@beverts312/backstage-plugin-rss-backend`. Run `yarn generate` in the
  backend package after changing the spec.
- **Config schema** (`config.d.ts`): the `rss` config keys.
