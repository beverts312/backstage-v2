import {
  mockApis,
  renderInTestApp,
  renderTestApp,
} from '@backstage/frontend-test-utils';
import userEvent from '@testing-library/user-event';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { convertLegacyRouteRef } from '@backstage/core-compat-api';
import { entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import {
  CalendarEvent,
  EventInput,
  EventOccurrence,
  OccurrenceExceptionInput,
} from '@beverts312/backstage-plugin-calendar-common';
import { CalendarApi, calendarApiRef, ListOccurrencesQuery } from '../api';
import { calendarPlugin } from '../plugin';
import { rootRouteRef } from '../routes';

export const EVENT_ID = '00000000-0000-4000-8000-000000000001';

/** An occurrence with defaults: Monday 21 December 2026, 09:00 in Denver. */
export function makeOccurrence(
  overrides: Partial<EventOccurrence> = {},
): EventOccurrence {
  return {
    eventId: EVENT_ID,
    originalStart: '2026-12-21T16:00:00.000Z',
    title: 'Standup',
    description: 'Daily **sync**.',
    allDay: false,
    start: '2026-12-21T16:00:00.000Z',
    end: '2026-12-21T16:15:00.000Z',
    timeZone: 'America/Denver',
    location: 'Room 4',
    url: null,
    category: 'all-hands',
    ownerRef: null,
    entityRefs: [],
    recurring: false,
    modified: false,
    ...overrides,
  };
}

/** An event with defaults matching {@link makeOccurrence}. */
export function makeEvent(
  overrides: Partial<CalendarEvent> = {},
): CalendarEvent {
  return {
    id: EVENT_ID,
    title: 'Standup',
    description: 'Daily **sync**.',
    allDay: false,
    start: '2026-12-21T16:00:00.000Z',
    end: '2026-12-21T16:15:00.000Z',
    timeZone: 'America/Denver',
    rrule: null,
    location: 'Room 4',
    url: null,
    category: 'all-hands',
    ownerRef: null,
    entityRefs: [],
    exceptions: [],
    createdBy: 'user:default/alice',
    updatedBy: 'user:default/alice',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

/** A mocked calendar API; every method is a jest mock. */
export function mockCalendarApi(
  occurrences: EventOccurrence[] = [],
): jest.Mocked<CalendarApi> {
  return {
    listOccurrences: jest.fn<
      Promise<EventOccurrence[]>,
      [ListOccurrencesQuery]
    >(async () => occurrences),
    getEvent: jest.fn<Promise<CalendarEvent>, [string]>(async () =>
      makeEvent(),
    ),
    createEvent: jest.fn<Promise<CalendarEvent>, [EventInput]>(async () =>
      makeEvent(),
    ),
    updateEvent: jest.fn<Promise<CalendarEvent>, [string, EventInput]>(
      async () => makeEvent(),
    ),
    deleteEvent: jest.fn<Promise<void>, [string]>(async () => {}),
    updateOccurrence: jest.fn<
      Promise<CalendarEvent>,
      [string, OccurrenceExceptionInput]
    >(async () => makeEvent()),
    restoreOccurrence: jest.fn<Promise<CalendarEvent>, [string, string]>(
      async () => makeEvent(),
    ),
  };
}

/** Enters text into a field in one input event. */
export async function enterText(field: HTMLElement, text: string) {
  await userEvent.click(field);
  await userEvent.paste(text);
}

export const CATEGORIES = [
  { id: 'all-hands', label: 'All-hands', color: '#1d76db' },
  { id: 'holiday', label: 'Holiday', color: '#0e8a16' },
];

/** Renders the calendar plugin in a test app at `path`. */
export function renderCalendar(
  path: string,
  api: CalendarApi,
  { deny = [], catalog = true }: { deny?: string[]; catalog?: boolean } = {},
) {
  return renderTestApp({
    features: [calendarPlugin],
    initialRouteEntries: [path],
    config: { calendar: { categories: CATEGORIES } },
    mountedRoutes: {
      '/catalog/:namespace/:kind/:name': convertLegacyRouteRef(entityRouteRef),
    },
    apis: [
      [calendarApiRef, api],
      mockApis.permission({
        authorize: request =>
          deny.includes(request.permission.name)
            ? AuthorizeResult.DENY
            : AuthorizeResult.ALLOW,
      }),
      ...(catalog ? [catalogApiMock({ entities: [] })] : []),
    ],
  });
}

/** Renders a component in a test app with the calendar page mounted. */
export function renderWithCalendar(element: JSX.Element, api: CalendarApi) {
  return renderInTestApp(element, {
    config: { calendar: { categories: CATEGORIES } },
    mountedRoutes: {
      '/calendar': rootRouteRef,
      '/catalog/:namespace/:kind/:name': convertLegacyRouteRef(entityRouteRef),
    },
    apis: [[calendarApiRef, api], catalogApiMock({ entities: [] })],
  });
}
