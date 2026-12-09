# @beverts312/backstage-plugin-calendar

## 0.1.0

### Minor Changes

- [#75](https://github.com/beverts312/backstage-v2/pull/75) [`511cf81`](https://github.com/beverts312/backstage-v2/commit/511cf81e22396a7b196f4e64298e422c6cab11f1) Thanks [@beverts312](https://github.com/beverts312)! - Add the calendar page at `/calendar`, with month, week and agenda views, a category filter and dialogs for calendar admins to create, edit and delete events and to change one date of a repeating event. Add `UpcomingEventsCard`, `CalendarMonthCard` and `EntityEventsCard`, home page widgets for upcoming events and the month, and an entity card for events related to an entity.

- [#73](https://github.com/beverts312/backstage-v2/pull/73) [`de99254`](https://github.com/beverts312/backstage-v2/commit/de992545d76ce90c7e9ee0b34553a33374acb03f) Thanks [@beverts312](https://github.com/beverts312)! - Add the Company Calendar plugin packages: the frontend plugin, a backend
  plugin that for now serves only a health check, and the common package with
  the plugin ID and the `calendar.categories` config schema.

### Patch Changes

- [#76](https://github.com/beverts312/backstage-v2/pull/76) [`763af63`](https://github.com/beverts312/backstage-v2/commit/763af6333433e50d42a72094c5b1282f71a701cc) Thanks [@beverts312](https://github.com/beverts312)! - Document the calendar's configuration (`calendar.admins` and `calendar.categories`), its dev app with example events and its e2e tests. The backend's package description no longer mentions an ICS feed, which is not part of the plugin.
- Updated dependencies [[`d2b7bf8`](https://github.com/beverts312/backstage-v2/commit/d2b7bf88d7538d785a3ff9ea5a8ef705e54cc2e0), [`de99254`](https://github.com/beverts312/backstage-v2/commit/de992545d76ce90c7e9ee0b34553a33374acb03f)]:
  - @beverts312/backstage-plugin-calendar-common@0.1.0
