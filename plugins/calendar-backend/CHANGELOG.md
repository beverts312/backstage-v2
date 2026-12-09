# @beverts312/backstage-plugin-calendar-backend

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

### Patch Changes

- [#76](https://github.com/beverts312/backstage-v2/pull/76) [`763af63`](https://github.com/beverts312/backstage-v2/commit/763af6333433e50d42a72094c5b1282f71a701cc) Thanks [@beverts312](https://github.com/beverts312)! - Document the calendar's configuration (`calendar.admins` and `calendar.categories`), its dev app with example events and its e2e tests. The backend's package description no longer mentions an ICS feed, which is not part of the plugin.
- Updated dependencies [[`d2b7bf8`](https://github.com/beverts312/backstage-v2/commit/d2b7bf88d7538d785a3ff9ea5a8ef705e54cc2e0), [`de99254`](https://github.com/beverts312/backstage-v2/commit/de992545d76ce90c7e9ee0b34553a33374acb03f)]:
  - @beverts312/backstage-plugin-calendar-common@0.1.0
