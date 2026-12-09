import { EntityProvider } from '@backstage/plugin-catalog-react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Settings } from 'luxon';
import {
  EVENT_ID,
  makeOccurrence,
  mockCalendarApi,
  renderWithCalendar,
} from '../../__testUtils__';
import { CalendarMonthCard } from './CalendarMonthCard';
import { EntityEventsCard } from './EntityEventsCard';
import { UpcomingEventsCard } from './UpcomingEventsCard';

// Tuesday 15 December 2026, 10:00 in Denver.
const NOW = Date.parse('2026-12-15T17:00:00.000Z');
const originalNow = Settings.now;
beforeEach(() => {
  Settings.now = () => NOW;
});
afterEach(() => {
  Settings.now = originalNow;
});

const holiday = makeOccurrence({
  eventId: 'holiday',
  originalStart: '2026-12-24',
  title: 'Winter break',
  allDay: true,
  start: '2026-12-24',
  end: '2026-12-27',
  category: 'holiday',
});

describe('UpcomingEventsCard', () => {
  it('lists the next events with links to the calendar', async () => {
    const api = mockCalendarApi([makeOccurrence(), holiday]);
    renderWithCalendar(<UpcomingEventsCard />, api);

    const link = await screen.findByRole('link', { name: 'Standup' });
    expect(link).toHaveAttribute(
      'href',
      `/calendar?view=agenda&date=2026-12-21&event=${EVENT_ID}&at=2026-12-21T16%3A00%3A00.000Z`,
    );
    expect(screen.getByText('Upcoming events')).toBeInTheDocument();
    expect(screen.getByText('Winter break')).toBeInTheDocument();
    expect(screen.getByText('Monday, December 21')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open calendar' })).toHaveAttribute(
      'href',
      '/calendar',
    );
    expect(api.listOccurrences).toHaveBeenCalledWith({
      from: new Date(NOW),
      // 90 days on, still 10:00 in Denver, now on daylight saving time.
      to: new Date('2027-03-15T16:00:00.000Z'),
      category: undefined,
      entityRef: undefined,
    });
  });

  it('filters by categories and caps the count', async () => {
    const api = mockCalendarApi([
      makeOccurrence(),
      holiday,
      { ...holiday, originalStart: '2026-12-31', start: '2026-12-31' },
    ]);
    renderWithCalendar(
      <UpcomingEventsCard
        title="Holidays"
        categories={['holiday', 'all-hands']}
        count={2}
      />,
      api,
    );
    expect(await screen.findByText('Standup')).toBeInTheDocument();
    expect(screen.getByText('Holidays')).toBeInTheDocument();
    expect(screen.getAllByText('Winter break')).toHaveLength(1);
  });

  it('says when there is nothing coming up', async () => {
    renderWithCalendar(<UpcomingEventsCard />, mockCalendarApi());
    expect(await screen.findByText('No upcoming events')).toBeInTheDocument();
  });
});

describe('CalendarMonthCard', () => {
  it('marks days with events and links them to the calendar', async () => {
    const api = mockCalendarApi([makeOccurrence(), holiday]);
    renderWithCalendar(<CalendarMonthCard />, api);

    expect(
      await screen.findByRole('link', {
        name: 'Monday, December 21, 1 event',
      }),
    ).toHaveAttribute('href', '/calendar?view=agenda&date=2026-12-21');
    expect(
      screen.getByRole('link', { name: 'Saturday, December 26, 1 event' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Tuesday, December 15' }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(
      await screen.findByRole('list', { name: 'January 2027' }),
    ).toBeInTheDocument();
    expect(api.listOccurrences).toHaveBeenCalledTimes(2);
  });
});

describe('EntityEventsCard', () => {
  const entity = {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: { name: 'orders', namespace: 'default' },
    spec: {},
  };

  it('shows events related to the entity', async () => {
    const api = mockCalendarApi([
      makeOccurrence({ entityRefs: ['component:default/orders'] }),
    ]);
    renderWithCalendar(
      <EntityProvider entity={entity}>
        <EntityEventsCard />
      </EntityProvider>,
      api,
    );
    expect(await screen.findByRole('link', { name: 'Standup' })).toBeVisible();
    expect(api.listOccurrences).toHaveBeenCalledWith(
      expect.objectContaining({ entityRef: 'component:default/orders' }),
    );
  });

  it('renders nothing without events', async () => {
    const api = mockCalendarApi();
    renderWithCalendar(
      <EntityProvider entity={entity}>
        <EntityEventsCard />
      </EntityProvider>,
      api,
    );
    await waitFor(() => expect(api.listOccurrences).toHaveBeenCalled());
    expect(screen.queryByText('Upcoming events')).toBeNull();
  });
});
