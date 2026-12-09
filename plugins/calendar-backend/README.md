# calendar-backend

The backend of the Company Calendar plugin. It stores company events, one-off
or recurring, serves the occurrences of those events in a date range, and lets
single occurrences of a recurring event be cancelled or changed.

Events live in the plugin's own database, through the backend's database
service (SQLite locally, Postgres in production). Every write is recorded as
an audit event (`calendar.event-create`, `calendar.occurrence-update`, ...).

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-calendar-backend'));
```

Install the frontend plugin, `@beverts312/backstage-plugin-calendar`, in the
app.

## Configuration

```yaml
calendar:
  # Users and groups that may create, change and delete events, with the
  # app's permission policy in this repository. Empty by default, so no one
  # can until some are added.
  admins:
    - group:default/calendar-admins
  # Optional. When set, an event's category must be one of these IDs.
  categories:
    - id: holiday
      label: Holiday
      color: '#0e8a16'
    - id: all-hands
      label: All-hands
```

## Events, time zones and recurrence

A timed event has a `start` and `end` with an offset, stored in UTC, and a
`timeZone` it follows. An all-day event has dates, with an exclusive `end`.

A recurring event has an RFC 5545 `rrule`, such as `FREQ=WEEKLY;BYDAY=MO`
(`YEARLY`, `MONTHLY`, `WEEKLY` or `DAILY`; no `DTSTART` or `TZID`). The rule
repeats the event's local time in its time zone, so a 09:00 meeting in
`America/Denver` stays at 09:00 across daylight saving changes. A date-only
`UNTIL` includes that day; one with a time is in UTC.

Occurrences are expanded when they are asked for. A cancelled occurrence is
left out, and a changed one appears where it was moved to. When an event is
updated, changes to occurrences it no longer has are dropped.

## API

| Method and path                                       | Permission              | Does                                                 |
| ----------------------------------------------------- | ----------------------- | ---------------------------------------------------- |
| `GET /occurrences?from=&to=&category=&entityRef=`     | `calendar.event.read`   | Occurrences overlapping a range (≤ 400 days)         |
| `POST /events`                                        | `calendar.event.create` | Create an event                                      |
| `GET /events/{eventId}`                               | `calendar.event.read`   | An event, with its changed and cancelled occurrences |
| `PUT /events/{eventId}`                               | `calendar.event.update` | Replace an event                                     |
| `DELETE /events/{eventId}`                            | `calendar.event.delete` | Delete an event and all its occurrences              |
| `PUT /events/{eventId}/occurrences`                   | `calendar.event.update` | Cancel or change one occurrence                      |
| `DELETE /events/{eventId}/occurrences?originalStart=` | `calendar.event.update` | Undo the change to one occurrence                    |

The spec is in `src/schema/openapi.yaml`. After changing it, run
`yarn generate` to update the server types here and the client in
`@beverts312/backstage-plugin-calendar-common`.

All four permissions are basic permissions. The app's permission policy
decides who has them; in this repository, signed-in users may read and
members of `calendar.admins` may write.

## Development

Run `yarn start` in this package to serve the plugin on its own with mock
auth and every permission allowed. See `dev/index.ts` for example requests.
