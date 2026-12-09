# @beverts312/backstage-plugin-calendar-common

Shared contract for the Company Calendar plugin, used by
`@beverts312/backstage-plugin-calendar` (frontend) and
`@beverts312/backstage-plugin-calendar-backend`.

## Exports

- **Constants** (`constants.ts`): `CALENDAR_PLUGIN_ID`.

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
