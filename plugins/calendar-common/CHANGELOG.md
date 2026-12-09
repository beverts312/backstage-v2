# @beverts312/backstage-plugin-calendar-common

## 0.1.0

### Minor Changes

- [#74](https://github.com/beverts312/backstage-v2/pull/74) [`d2b7bf8`](https://github.com/beverts312/backstage-v2/commit/d2b7bf88d7538d785a3ff9ea5a8ef705e54cc2e0) Thanks [@beverts312](https://github.com/beverts312)! - Add company calendar events. `calendar-common` has the event, occurrence and
  change types, validation, the `calendar.event.*` permissions and a generated
  API client. `calendar-backend` stores events in its database, expands
  recurring events (RFC 5545 RRULEs that keep their local time across daylight
  saving changes) into occurrences for a date range, lets single occurrences be
  cancelled or changed, and audits every write.

- [#73](https://github.com/beverts312/backstage-v2/pull/73) [`de99254`](https://github.com/beverts312/backstage-v2/commit/de992545d76ce90c7e9ee0b34553a33374acb03f) Thanks [@beverts312](https://github.com/beverts312)! - Add the Company Calendar plugin packages: the frontend plugin, a backend
  plugin that for now serves only a health check, and the common package with
  the plugin ID and the `calendar.categories` config schema.
