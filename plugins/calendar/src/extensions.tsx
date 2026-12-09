import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { HomePageWidgetBlueprint } from '@backstage/plugin-home-react/alpha';
import { z } from 'zod';

const categories = z.array(z.string()).optional();

/**
 * Home page widget with the next company events. Configurable with `count`,
 * `days` and `categories`.
 */
export const upcomingEventsWidget = HomePageWidgetBlueprint.makeWithOverrides({
  name: 'upcoming-events',
  configSchema: {
    count: z.number().int().min(1).max(50).default(5),
    days: z.number().int().min(1).max(365).default(90),
    categories,
  },
  factory(originalFactory, { config }) {
    return originalFactory({
      name: 'CalendarUpcomingEvents',
      title: 'Upcoming events',
      description: 'The next company events from the calendar',
      layout: {
        width: { defaultColumns: 4, minColumns: 3 },
        height: { defaultRows: 4, minRows: 2 },
      },
      components: () =>
        import('./components/cards').then(m => ({
          Content: () => (
            <m.UpcomingEvents
              count={config.count}
              days={config.days}
              categories={config.categories}
            />
          ),
        })),
    });
  },
});

/**
 * Home page widget with a small month calendar. Configurable with
 * `categories`.
 */
export const calendarMonthWidget = HomePageWidgetBlueprint.makeWithOverrides({
  name: 'month',
  configSchema: { categories },
  factory(originalFactory, { config }) {
    return originalFactory({
      name: 'CalendarMonth',
      title: 'Calendar',
      description: 'This month at a glance, linking to the calendar',
      layout: {
        width: { defaultColumns: 3, minColumns: 3 },
        height: { defaultRows: 4, minRows: 4 },
      },
      components: () =>
        import('./components/cards').then(m => ({
          Content: () => <m.CalendarMonth categories={config.categories} />,
        })),
    });
  },
});

/**
 * Entity page card with the next events related to the entity. Renders
 * nothing for entities without events. Configurable with `count`, `days`,
 * `categories` and the blueprint's own `filter`.
 */
export const entityEventsCard = EntityCardBlueprint.makeWithOverrides({
  name: 'upcoming-events',
  configSchema: {
    count: z.number().int().min(1).max(50).default(5),
    days: z.number().int().min(1).max(365).default(90),
    categories,
  },
  factory(originalFactory, { config }) {
    return originalFactory({
      type: 'content',
      loader: () =>
        import('./components/cards').then(m => (
          <m.EntityEventsCard
            count={config.count}
            days={config.days}
            categories={config.categories}
          />
        )),
    });
  },
});
