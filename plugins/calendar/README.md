# @beverts312/backstage-plugin-calendar

A company calendar for Backstage: a calendar page where approved members
manage company events (all-hands, holidays, releases, trainings), and cards
and components that show those events on the homepage, on entity pages and in
other plugins.

Built on the new frontend system. Pair it with
`@beverts312/backstage-plugin-calendar-backend`, which stores the events.

## Installation

```bash
yarn --cwd packages/app add @beverts312/backstage-plugin-calendar
```

Apps that use package discovery (`app.packages: all`) pick it up
automatically.

## Calendar page

The plugin adds a page at `/calendar`, with a sidebar item:

- **Month**, **week** and **agenda** (next 30 days) views, and a category
  filter when `calendar.categories` is configured.
- Times show in the viewer's time zone; an event's details also show its own
  zone when that differs.
- Members allowed to change events (by default the `calendar.admins` in the
  app policy) see **New event**, and can edit or delete events, and edit,
  cancel or restore one date of a repeating event.

The page keeps its state in the URL, so links can open a given view or event:

| Parameter  | Meaning                                                   |
| ---------- | --------------------------------------------------------- |
| `view`     | `month` (default), `week` or `agenda`                     |
| `date`     | A day in the period to show, `YYYY-MM-DD`; today if unset |
| `category` | Only show events in this category                         |
| `event`    | An event id; opens its details, together with `at`        |
| `at`       | The occurrence's original start, as the API returns it    |

## Development

Run `yarn start` in this package to serve the plugin on its own.
