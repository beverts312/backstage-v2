---
'@beverts312/backstage-plugin-calendar-common': minor
'@beverts312/backstage-plugin-calendar-backend': minor
---

Add company calendar events. `calendar-common` has the event, occurrence and
change types, validation, the `calendar.event.*` permissions and a generated
API client. `calendar-backend` stores events in its database, expands
recurring events (RFC 5545 RRULEs that keep their local time across daylight
saving changes) into occurrences for a date range, lets single occurrences be
cancelled or changed, and audits every write.
