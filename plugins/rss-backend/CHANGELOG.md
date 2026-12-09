# @beverts312/backstage-plugin-rss-backend

## 0.1.0

### Minor Changes

- [#82](https://github.com/beverts312/backstage-v2/pull/82) [`ef03ab7`](https://github.com/beverts312/backstage-v2/commit/ef03ab75e7e2ab0416b2c293775dce48d8a9b038) Thanks [@beverts312](https://github.com/beverts312)! - Add the RSS plugin: a news page and a home page widget that show the RSS 2.0 and Atom feeds listed under `rss.feeds`. The backend fetches each feed from a fixed config list only, refuses non-public addresses, sanitizes summaries, caches the items and serves the last cached items when a refresh fails.

### Patch Changes

- Updated dependencies [[`ef03ab7`](https://github.com/beverts312/backstage-v2/commit/ef03ab75e7e2ab0416b2c293775dce48d8a9b038)]:
  - @beverts312/backstage-plugin-rss-common@0.1.0
