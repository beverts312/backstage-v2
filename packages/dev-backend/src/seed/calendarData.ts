import {
  EventInput,
  OccurrenceExceptionInput,
} from '@beverts312/backstage-plugin-calendar-common';
import { DateTime } from 'luxon';

/** An example event, with changes to single occurrences of a series. */
export interface SeedEvent extends EventInput {
  exceptions?: OccurrenceExceptionInput[];
}

/** The categories of `app-config.yaml` in this package. */
export const seedCategories = ['holiday', 'all-hands', 'release', 'training'];

const NEW_YORK = 'America/New_York';
const PLATFORM = 'group:default/platform';
const SRE = 'group:default/sre';

/** A wall-clock time in `zone`, as the UTC instant the API stores. */
function at(day: DateTime, time: string, zone = NEW_YORK): DateTime {
  const [hour, minute] = time.split(':').map(Number);
  return DateTime.fromObject(
    { year: day.year, month: day.month, day: day.day, hour, minute },
    { zone },
  );
}

const iso = (time: DateTime) => time.toUTC().toISO()!;
const date = (day: DateTime) => day.toISODate()!;

/**
 * The example events, around `now` so the calendar and the upcoming events
 * cards always have something to show:
 *
 * - a monthly all-hands and yearly holidays (recurring, all-day);
 * - weekly platform office hours, with one date cancelled and one moved;
 * - a release and an incident response training linked to catalog entities;
 * - a two-day office closure (all-day, one-off) and a past launch.
 */
export function seedEvents(now: Date = new Date()): SeedEvent[] {
  const today = DateTime.fromJSDate(now, { zone: NEW_YORK }).startOf('day');
  // The first Thursday of two months ago, as the first all-hands.
  const monthStart = today.startOf('month').minus({ months: 2 });
  const allHands = monthStart.plus({ days: (4 - monthStart.weekday + 7) % 7 });
  // The Tuesday of this week, as the first office hours.
  const tuesday = today.startOf('week').plus({ days: 1 });
  const officeHours = at(tuesday.minus({ weeks: 4 }), '10:00');
  const releaseDay = today.plus({ days: 3 });
  const trainingDay = today.plus({ days: 8 });
  const closure = today.plus({ days: 14 });

  return [
    {
      title: 'Company all-hands',
      description: [
        'Monthly update from the leadership team, followed by **Q&A**.',
        '',
        'Questions can be added to the all-hands doc beforehand.',
      ].join('\n'),
      start: iso(at(allHands, '17:00')),
      end: iso(at(allHands, '18:00')),
      timeZone: NEW_YORK,
      rrule: 'FREQ=MONTHLY;BYDAY=1TH',
      location: 'Main auditorium',
      url: 'https://meet.example.com/all-hands',
      category: 'all-hands',
    },
    {
      title: "New Year's Day",
      allDay: true,
      start: '2025-01-01',
      end: '2025-01-02',
      timeZone: NEW_YORK,
      rrule: 'FREQ=YEARLY',
      category: 'holiday',
    },
    {
      title: 'Independence Day',
      allDay: true,
      start: '2025-07-04',
      end: '2025-07-05',
      timeZone: NEW_YORK,
      rrule: 'FREQ=YEARLY',
      category: 'holiday',
    },
    {
      title: 'Christmas Day',
      allDay: true,
      start: '2025-12-25',
      end: '2025-12-26',
      timeZone: NEW_YORK,
      rrule: 'FREQ=YEARLY',
      category: 'holiday',
    },
    {
      title: 'Platform office hours',
      description:
        'Drop in with questions about the developer portal, CI or deployments.',
      start: iso(officeHours),
      end: iso(officeHours.plus({ minutes: 45 })),
      timeZone: NEW_YORK,
      rrule: 'FREQ=WEEKLY;BYDAY=TU',
      url: 'https://meet.example.com/platform-office-hours',
      category: 'training',
      ownerRef: PLATFORM,
      entityRefs: ['system:default/developer-portal'],
      exceptions: [
        // Next week's is cancelled, and the one after moves to Thursday.
        { originalStart: iso(officeHours.plus({ weeks: 5 })), cancelled: true },
        {
          originalStart: iso(officeHours.plus({ weeks: 6 })),
          overrides: {
            title: 'Platform office hours (moved to Thursday)',
            start: iso(officeHours.plus({ weeks: 6, days: 2 })),
            end: iso(officeHours.plus({ weeks: 6, days: 2, minutes: 45 })),
          },
        },
      ],
    },
    {
      title: 'Payments API 2.0 release',
      description:
        'Version 2.0 of the payments API goes live. Deploys are frozen for the payments system that day.',
      start: iso(at(releaseDay, '14:00')),
      end: iso(at(releaseDay, '16:00')),
      timeZone: NEW_YORK,
      category: 'release',
      ownerRef: PLATFORM,
      entityRefs: ['component:default/payments-api', 'system:default/payments'],
    },
    {
      title: 'Incident response training',
      description:
        'How we run incidents: roles, the incident channel, status page updates and writing the postmortem.',
      start: iso(at(trainingDay, '13:00', 'Europe/London')),
      end: iso(at(trainingDay, '15:00', 'Europe/London')),
      timeZone: 'Europe/London',
      location: 'London office, room 4.2',
      url: 'https://meet.example.com/incident-training',
      category: 'training',
      ownerRef: SRE,
      entityRefs: ['component:default/status-page', SRE],
    },
    {
      title: 'Office closed for the move',
      description: 'The New York office is closed while we move floors.',
      allDay: true,
      start: date(closure),
      end: date(closure.plus({ days: 2 })),
      timeZone: NEW_YORK,
      location: 'New York office',
      category: 'holiday',
    },
    {
      title: 'Developer portal launch',
      description: 'The developer portal went live for every team.',
      start: iso(at(today.minus({ days: 10 }), '11:00')),
      end: iso(at(today.minus({ days: 10 }), '12:00')),
      timeZone: NEW_YORK,
      category: 'release',
      ownerRef: PLATFORM,
      entityRefs: ['system:default/developer-portal'],
    },
  ];
}
