import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { CALENDAR_PLUGIN_ID } from '@beverts312/backstage-plugin-calendar-common';
import { RiCalendarLine } from '@remixicon/react';
import { CalendarClient, calendarApiRef } from './api';
import {
  calendarMonthWidget,
  entityEventsCard,
  upcomingEventsWidget,
} from './extensions';
import { rootRouteRef } from './routes';

/**
 * The calendar API, backed by the calendar backend.
 */
export const calendarApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: calendarApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new CalendarClient({ discoveryApi, fetchApi }),
    }),
});

/**
 * The company calendar at `/calendar`, also shown as a sidebar item.
 */
export const calendarPage = PageBlueprint.make({
  params: {
    path: '/calendar',
    title: 'Calendar',
    icon: <RiCalendarLine size={20} />,
    routeRef: rootRouteRef,
    loader: () =>
      import('./components/CalendarPage').then(m => <m.CalendarPage />),
  },
});

/**
 * Frontend plugin with the company calendar page and event components.
 *
 * @public
 */
export const calendarPlugin = createFrontendPlugin({
  pluginId: CALENDAR_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [
    calendarApi,
    calendarPage,
    upcomingEventsWidget,
    calendarMonthWidget,
    entityEventsCard,
  ],
  routes: {
    root: rootRouteRef,
  },
});
