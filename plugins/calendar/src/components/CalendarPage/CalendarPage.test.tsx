import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  EVENT_ID,
  enterText,
  makeEvent,
  makeOccurrence,
  mockCalendarApi,
  renderCalendar,
} from '../../__testUtils__';

const DECEMBER = '/calendar?date=2026-12-15';
const WRITES = [
  'calendar.event.create',
  'calendar.event.update',
  'calendar.event.delete',
];

describe('CalendarPage', () => {
  it('shows a month of events', async () => {
    const api = mockCalendarApi([
      makeOccurrence(),
      makeOccurrence({
        eventId: 'holiday',
        originalStart: '2026-12-24',
        title: 'Winter break',
        allDay: true,
        start: '2026-12-24',
        end: '2026-12-27',
        category: 'holiday',
      }),
    ]);
    renderCalendar(DECEMBER, api);

    expect(
      await screen.findByRole('grid', { name: 'December 2026' }),
    ).toBeInTheDocument();
    const day21 = screen.getByRole('gridcell', { name: 'Monday, December 21' });
    expect(
      within(day21).getByRole('button', { name: 'Standup, 9:00 AM – 9:15 AM' }),
    ).toBeInTheDocument();
    for (const day of ['Thursday, December 24', 'Saturday, December 26']) {
      expect(
        within(screen.getByRole('gridcell', { name: day })).getByText(
          'Winter break',
        ),
      ).toBeInTheDocument();
    }
    expect(api.listOccurrences).toHaveBeenCalledWith({
      from: new Date('2026-11-30T07:00:00.000Z'),
      to: new Date('2027-01-11T07:00:00.000Z'),
      category: undefined,
    });
  });

  it('switches views and moves through time', async () => {
    const api = mockCalendarApi([makeOccurrence()]);
    renderCalendar(DECEMBER, api);
    await screen.findByRole('grid', { name: 'December 2026' });

    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(
      await screen.findByRole('grid', { name: 'January 2027' }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'Agenda' }));
    expect(await screen.findByText('Monday, December 21')).toBeInTheDocument();
    expect(screen.getByText('9:00 AM – 9:15 AM')).toBeInTheDocument();
    expect(api.listOccurrences).toHaveBeenLastCalledWith(
      expect.objectContaining({ from: new Date('2027-01-15T07:00:00.000Z') }),
    );
  });

  it('filters by category', async () => {
    const api = mockCalendarApi();
    renderCalendar(`${DECEMBER}&category=holiday`, api);
    await screen.findByRole('grid');
    expect(api.listOccurrences).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'holiday' }),
    );
  });

  it('shows an event, with actions for calendar admins', async () => {
    const api = mockCalendarApi([makeOccurrence({ recurring: true })]);
    renderCalendar(DECEMBER, api);

    await userEvent.click(
      await screen.findByRole('button', { name: /^Standup/ }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText('Mon, Dec 21, 9:00 AM – 9:15 AM'),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('Room 4')).toBeInTheDocument();
    expect(within(dialog).getByText('All-hands')).toBeInTheDocument();
    expect(within(dialog).getByText('sync')).toBeInTheDocument();
    for (const name of [
      'Edit series',
      'Edit this date',
      'Cancel this date',
      'Delete event',
    ]) {
      expect(within(dialog).getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('shows no editing to others', async () => {
    const api = mockCalendarApi([makeOccurrence()]);
    renderCalendar(DECEMBER, api, { deny: WRITES });

    await userEvent.click(
      await screen.findByRole('button', { name: /^Standup/ }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Room 4')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(
      within(dialog).queryByRole('button', { name: 'Delete event' }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: 'New event' })).toBeNull();
  });

  it('creates an event', async () => {
    const api = mockCalendarApi();
    renderCalendar(DECEMBER, api);

    await userEvent.click(
      await screen.findByRole('button', { name: 'New event' }),
    );
    const dialog = await screen.findByRole('dialog');
    await enterText(within(dialog).getByLabelText(/Title/), 'All-hands');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Create event' }),
    );

    await waitFor(() => expect(api.createEvent).toHaveBeenCalled());
    expect(api.createEvent.mock.calls[0][0]).toMatchObject({
      title: 'All-hands',
      allDay: false,
      start: '2026-12-01T09:00:00-07:00',
      end: '2026-12-01T10:00:00-07:00',
      timeZone: 'America/Denver',
      rrule: null,
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.listOccurrences).toHaveBeenCalledTimes(2);
  });

  it('creates events in apps without the catalog', async () => {
    const api = mockCalendarApi();
    renderCalendar(DECEMBER, api, { catalog: false });

    await userEvent.click(
      await screen.findByRole('button', { name: 'New event' }),
    );
    const dialog = await screen.findByRole('dialog');
    await enterText(within(dialog).getByLabelText(/Title/), 'Offsite');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Create event' }),
    );
    await waitFor(() => expect(api.createEvent).toHaveBeenCalled());
  });

  it('shows validation errors instead of saving', async () => {
    const api = mockCalendarApi();
    renderCalendar(DECEMBER, api);

    await userEvent.click(
      await screen.findByRole('button', { name: 'New event' }),
    );
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Create event' }),
    );
    expect(await within(dialog).findAllByRole('alert')).not.toHaveLength(0);
    expect(api.createEvent).not.toHaveBeenCalled();
  });

  it('edits a whole series', async () => {
    const api = mockCalendarApi([makeOccurrence({ recurring: true })]);
    api.getEvent.mockResolvedValue(
      makeEvent({ rrule: 'FREQ=WEEKLY;BYDAY=MO' }),
    );
    renderCalendar(DECEMBER, api);

    await userEvent.click(
      await screen.findByRole('button', { name: /^Standup/ }),
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Edit series' }),
    );
    const title = await screen.findByLabelText(/Title/);
    expect(title).toHaveValue('Standup');
    await enterText(title, ' (team)');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(api.updateEvent).toHaveBeenCalled());
    expect(api.updateEvent).toHaveBeenCalledWith(
      EVENT_ID,
      expect.objectContaining({
        title: 'Standup (team)',
        start: '2026-12-21T09:00:00-07:00',
        end: '2026-12-21T09:15:00-07:00',
        rrule: 'FREQ=WEEKLY;BYDAY=MO',
      }),
    );
  });

  it('cancels one date of a series', async () => {
    const api = mockCalendarApi([makeOccurrence({ recurring: true })]);
    renderCalendar(DECEMBER, api);

    await userEvent.click(
      await screen.findByRole('button', { name: /^Standup/ }),
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Cancel this date' }),
    );
    await waitFor(() =>
      expect(api.updateOccurrence).toHaveBeenCalledWith(EVENT_ID, {
        originalStart: '2026-12-21T16:00:00.000Z',
        cancelled: true,
      }),
    );
  });

  it('moves one date of a series', async () => {
    const api = mockCalendarApi([makeOccurrence({ recurring: true })]);
    renderCalendar(DECEMBER, api);

    await userEvent.click(
      await screen.findByRole('button', { name: /^Standup/ }),
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Edit this date' }),
    );
    const start = await screen.findByLabelText('Start time');
    await userEvent.clear(start);
    await userEvent.type(start, '10:00');
    const end = screen.getByLabelText('End time');
    await userEvent.clear(end);
    await userEvent.type(end, '10:15');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(api.updateOccurrence).toHaveBeenCalled());
    expect(api.updateOccurrence).toHaveBeenCalledWith(EVENT_ID, {
      originalStart: '2026-12-21T16:00:00.000Z',
      overrides: expect.objectContaining({
        start: '2026-12-21T10:00:00-07:00',
        end: '2026-12-21T10:15:00-07:00',
      }),
    });
  });

  it('deletes an event after confirming', async () => {
    const api = mockCalendarApi([makeOccurrence()]);
    renderCalendar(DECEMBER, api);

    await userEvent.click(
      await screen.findByRole('button', { name: /^Standup/ }),
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete event' }),
    );
    expect(screen.getByText('Delete this event?')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(api.deleteEvent).toHaveBeenCalledWith(EVENT_ID));
  });

  it('opens the occurrence a link points at', async () => {
    const api = mockCalendarApi([makeOccurrence()]);
    renderCalendar(
      `${DECEMBER}&event=${EVENT_ID}&at=2026-12-21T16:00:00.000Z`,
      api,
    );
    expect(
      await screen.findByRole('dialog', { name: 'Standup' }),
    ).toBeInTheDocument();
  });

  it('shows errors from the backend', async () => {
    const api = mockCalendarApi();
    api.listOccurrences.mockRejectedValue(new Error('Backend is down'));
    renderCalendar(DECEMBER, api);
    expect(
      await screen.findByText('Error: Backend is down', { selector: 'h6' }),
    ).toBeInTheDocument();
  });
});
