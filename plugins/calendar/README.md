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

## Home page widgets and entity card

With `@backstage/plugin-home`, two widgets can be added to the home page:

| Extension                                   | Component name           | Config                                 |
| ------------------------------------------- | ------------------------ | -------------------------------------- |
| `home-page-widget:calendar/upcoming-events` | `CalendarUpcomingEvents` | `count` (5), `days` (90), `categories` |
| `home-page-widget:calendar/month`           | `CalendarMonth`          | `categories`                           |

Use the component name in the home page's `defaultConfig` to place one:

```yaml
app:
  extensions:
    - home-page-widget:calendar/upcoming-events:
        config:
          count: 8
          categories: [all-hands, holiday]
    - page:home:
        config:
          defaultConfig:
            - component: CalendarUpcomingEvents
              column: 8
              row: 0
              width: 4
              height: 4
```

On entity pages, `entity-card:calendar/upcoming-events` lists the next
events related to the entity, and renders nothing for entities without any.
It takes the same `count`, `days` and `categories` config, and the usual
`filter`, e.g. `filter: kind:component,system`.

## Components

For other plugins and custom pages, the package exports:

| Component            | Shows                                                      |
| -------------------- | ---------------------------------------------------------- |
| `UpcomingEventsCard` | A card with the next events; `UpcomingEvents` without card |
| `CalendarMonthCard`  | A card with a small month; `CalendarMonth` without card    |
| `EntityEventsCard`   | The next events of the entity from `useEntity`             |
| `EventList`          | Occurrences grouped by day                                 |
| `EventChip`          | One occurrence as a small chip                             |

`UpcomingEvents` and the cards take `count`, `days`, `categories` and, except
for the entity card, `entityRef`. Items link to the calendar page when it is
installed.

## Configuration

The plugin reads `calendar.categories`, which the backend also uses to check
events, for the category filter, labels and colours:

```yaml
calendar:
  categories:
    - id: holiday
      label: Holiday
      color: '#0e8a16'
    - id: all-hands
      label: All-hands
```

Who may create, change and delete events is up to the app's permission
policy; in this repository, the users and groups in `calendar.admins`. See
the backend's README for the permissions.

## Development

The plugin is part of the app: run `yarn start` in the root directory and go
to [/calendar](http://localhost:3000/calendar).

To work on the plugin alone, run `yarn start` in `packages/dev-backend`, then
in this directory. The dev backend has example events (a monthly all-hands,
yearly holidays, weekly office hours with a cancelled and a moved date, a
release, a training and an office closure, some about catalog entities) and
runs the app's real permission policy, so the dev app asks which user to sign
in as:

- **Ada Admin**, a calendar admin, may create, change and delete events;
- **Alice Owner** and **Bob Reader** may only see them.

The dev app also has the catalog, with the calendar's card on entity pages
(try [Payments API](http://localhost:3000/catalog/default/component/payments-api)),
and a home page at `/home` with both widgets. `dev/app-config.yaml` sets its
categories and home page. Open any page with `?switch-user` to sign in as
someone else.

## E2E tests

`e2e-tests/calendar.test.ts` browses the agenda, month and week views and the
category filter as Bob, checks he cannot create, change or delete events,
creates, renames and deletes an event as Ada, and checks the home page
widgets and the entity card. Run it from the root:

```sh
yarn test:e2e --project @beverts312/backstage-plugin-calendar
```
