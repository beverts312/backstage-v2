# @beverts312/backstage-plugin-calendar-common

Shared contract for the Company Calendar plugin, used by
`@beverts312/backstage-plugin-calendar` (frontend) and
`@beverts312/backstage-plugin-calendar-backend`.

## Exports

- **Constants** (`constants.ts`): `CALENDAR_PLUGIN_ID` and the limits shared
  with the API (title, description, entity links, occurrence range).
- **Permissions** (`permissions.ts`): `calendar.event.read`,
  `calendar.event.create`, `calendar.event.update` and `calendar.event.delete`
  (all basic permissions), and `calendarPermissions`.
- **Validation** (`validation.ts`): zod schemas the backend uses for requests:
  `eventInputSchema({ categories })`, `occurrenceExceptionInputSchema(allDay)`
  and `occurrenceRangeSchema`, plus `normalizeRecurrenceRule` and
  `isValidTimeZone`.
- **API types and client** (`schema/openapi/generated`): `CalendarEvent`,
  `EventInput`, `EventOccurrence`, … and `DefaultApiClient`, generated from the
  spec in `@beverts312/backstage-plugin-calendar-backend`. Run `yarn generate`
  in that package after changing the spec.

## Events and time zones

A timed event has a `start` and `end` with an offset, stored in UTC, and a
`timeZone` that it follows: a weekly 09:00 meeting in `America/Denver` stays
at 09:00 local time across daylight saving changes. An all-day event has
dates instead, with an exclusive `end` (a one-day event on 15 December is
`2026-12-15` to `2026-12-16`).

Recurring events have an RFC 5545 `rrule` such as `FREQ=WEEKLY;BYDAY=MO`,
without `DTSTART` or `TZID`, which come from the event. Only `YEARLY`,
`MONTHLY`, `WEEKLY` and `DAILY` rules are allowed.

## Configuration

This package declares the `calendar.categories` config, read by both the
frontend and the backend:

```yaml
calendar:
  categories:
    - id: holiday
      label: Holiday
      color: '#0e8a16'
    - id: all-hands
      label: All-hands
```
