# calendar-backend

The backend of the Company Calendar plugin. It will store company events
(one-off and recurring), serve them for a date range, and publish an `.ics`
feed that calendar apps can subscribe to. In progress: for now it only serves
`GET /api/calendar/health`.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-calendar-backend'));
```

Install the frontend plugin, `@beverts312/backstage-plugin-calendar`, in the
app.

## Development

Run `yarn start` in this package to serve the plugin on its own with mock
auth.
