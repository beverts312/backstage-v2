# @beverts312/backstage-plugin-calendar

A company calendar for Backstage: a calendar page where approved members
manage company events (all-hands, holidays, releases, trainings), and cards
and components that show those events on the homepage, on entity pages and in
other plugins. In progress.

Built on the new frontend system. Pair it with
`@beverts312/backstage-plugin-calendar-backend`, which stores the events.

## Installation

```bash
yarn --cwd packages/app add @beverts312/backstage-plugin-calendar
```

Apps that use package discovery (`app.packages: all`) pick it up
automatically.

## Development

Run `yarn start` in this package to serve the plugin on its own.
