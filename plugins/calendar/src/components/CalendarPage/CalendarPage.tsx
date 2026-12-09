import {
  Content,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import { useApi, useAppSearchParams } from '@backstage/frontend-plugin-api';
import {
  Button,
  ButtonIcon,
  Flex,
  Select,
  Text,
  ToggleButton,
  ToggleButtonGroup,
} from '@backstage/ui';
import {
  CalendarEvent,
  EventOccurrence,
} from '@beverts312/backstage-plugin-calendar-common';
import { RiArrowLeftSLine, RiArrowRightSLine } from '@remixicon/react';
import { DateTime } from 'luxon';
import { CSSProperties, useEffect, useState } from 'react';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { calendarApiRef } from '../../api';
import {
  CalendarView,
  formatDay,
  occurrencesByDay,
  shiftAnchor,
  today,
  viewRange,
  viewTitle,
} from '../dates';
import { EventChip } from '../EventChip';
import { EventDetails } from '../EventDetails';
import {
  EventEditor,
  EventFormValues,
  OccurrenceEditor,
  eventToValues,
  newEventValues,
} from '../EventEditor';
import { EventList } from '../EventList';
import { useCategories } from '../useCategories';
import { useCalendarPermissions } from '../usePermissions';

const VIEWS: CalendarView[] = ['month', 'week', 'agenda'];
const MAX_CHIPS_PER_DAY = 3;

/** What, if anything, is open over the calendar. */
type Overlay =
  | { kind: 'details'; occurrence: EventOccurrence }
  | { kind: 'edit-event'; initial: EventFormValues; event?: CalendarEvent }
  | { kind: 'edit-occurrence'; occurrence: EventOccurrence };

const occurrenceKey = (o: EventOccurrence) => `${o.eventId}/${o.originalStart}`;

const WEEKDAY_NAMES = Array.from({ length: 7 }, (_, i) =>
  DateTime.fromISO('2026-01-05') // a Monday
    .plus({ days: i })
    .toLocaleString({ weekday: 'short' }),
);

function DayCell(props: {
  day: string;
  occurrences: EventOccurrence[];
  inMonth: boolean;
  compact: boolean;
  onSelect: (o: EventOccurrence) => void;
}) {
  const { day, occurrences, inMonth, compact, onSelect } = props;
  const [expanded, setExpanded] = useState(false);
  const isToday = day === today();
  const shown =
    compact && !expanded
      ? occurrences.slice(0, MAX_CHIPS_PER_DAY)
      : occurrences;
  const hidden = occurrences.length - shown.length;
  const style: CSSProperties = {
    minHeight: compact ? 104 : 240,
    padding: 4,
    border: '1px solid var(--bui-border-1)',
    background: inMonth ? 'var(--bui-bg-neutral-1)' : 'var(--bui-bg-app)',
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    minWidth: 0,
  };
  return (
    <div role="gridcell" aria-label={formatDay(day)} style={style}>
      <Text
        variant="body-small"
        weight={isToday ? 'bold' : 'regular'}
        color={inMonth ? 'primary' : 'secondary'}
        aria-current={isToday ? 'date' : undefined}
      >
        {DateTime.fromISO(day).day}
      </Text>
      {shown.map(o => (
        <EventChip
          key={occurrenceKey(o)}
          occurrence={o}
          onSelect={onSelect}
          hideTime={compact}
        />
      ))}
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          style={{
            padding: 0,
            border: 'none',
            background: 'none',
            color: 'var(--bui-fg-secondary)',
            font: 'inherit',
            fontSize: 'var(--bui-font-size-2)',
            textAlign: 'left',
            cursor: 'pointer',
          }}
        >
          {hidden} more
        </button>
      )}
    </div>
  );
}

function Grid(props: {
  view: 'month' | 'week';
  anchor: string;
  days: string[];
  occurrences: EventOccurrence[];
  onSelect: (o: EventOccurrence) => void;
}) {
  const { view, anchor, days, occurrences, onSelect } = props;
  const byDay = occurrencesByDay(occurrences);
  const month = DateTime.fromISO(anchor).month;
  const rows = Array.from({ length: days.length / 7 }, (_, i) =>
    days.slice(i * 7, i * 7 + 7),
  );
  return (
    <div role="grid" aria-label={viewTitle(view, anchor)}>
      <div
        role="row"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}
      >
        {WEEKDAY_NAMES.map(name => (
          <div role="columnheader" key={name} style={{ padding: 4 }}>
            <Text variant="body-small" color="secondary">
              {name}
            </Text>
          </div>
        ))}
      </div>
      {rows.map(week => (
        <div
          role="row"
          key={week[0]}
          style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}
        >
          {week.map(day => (
            <DayCell
              key={day}
              day={day}
              occurrences={byDay.get(day) ?? []}
              inMonth={view === 'week' || DateTime.fromISO(day).month === month}
              compact={view === 'month'}
              onSelect={onSelect}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * The company calendar: month, week and agenda views of events, a category
 * filter, and, for calendar admins, creating and editing events.
 */
export function CalendarPage() {
  const calendarApi = useApi(calendarApiRef);
  const { categories } = useCategories();
  const { canCreate } = useCalendarPermissions();
  const [params, setParams] = useAppSearchParams();

  const view = (VIEWS as string[]).includes(params.get('view') ?? '')
    ? (params.get('view') as CalendarView)
    : 'month';
  const dateParam = params.get('date');
  const anchor =
    dateParam && DateTime.fromISO(dateParam).isValid ? dateParam : today();
  const category = params.get('category') ?? '';

  const update = (patch: Record<string, string | undefined>) => {
    setParams(
      previous => {
        const next = new URLSearchParams(previous);
        for (const [key, value] of Object.entries(patch)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true },
    );
  };

  const { days, from, to } = viewRange(view, anchor);
  const occurrences = useAsyncRetry(
    () =>
      calendarApi.listOccurrences({
        from,
        to,
        category: category || undefined,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [calendarApi, view, anchor, category],
  );

  const [overlay, setOverlay] = useState<Overlay>();
  const close = () => {
    setOverlay(undefined);
    update({ event: undefined, at: undefined });
  };
  const changed = () => {
    close();
    occurrences.retry();
  };

  // Opens the occurrence a link points at, once it has loaded.
  const linkedEvent = params.get('event');
  const linkedAt = params.get('at');
  useEffect(() => {
    if (!linkedEvent || !linkedAt || overlay || !occurrences.value) {
      return;
    }
    const match = occurrences.value.find(
      o => o.eventId === linkedEvent && o.originalStart === linkedAt,
    );
    if (match) {
      setOverlay({ kind: 'details', occurrence: match });
    }
  }, [linkedEvent, linkedAt, overlay, occurrences.value]);

  const select = (occurrence: EventOccurrence) =>
    setOverlay({ kind: 'details', occurrence });

  let body;
  if (occurrences.error) {
    body = <ResponseErrorPanel error={occurrences.error} />;
  } else if (occurrences.loading && !occurrences.value) {
    body = <Progress />;
  } else if (view === 'agenda') {
    body = (
      <EventList
        occurrences={occurrences.value ?? []}
        onSelect={select}
        emptyMessage="No events in the next 30 days"
      />
    );
  } else {
    body = (
      <Grid
        view={view}
        anchor={anchor}
        days={days}
        occurrences={occurrences.value ?? []}
        onSelect={select}
      />
    );
  }

  return (
    <Content>
      <Flex direction="column" gap="4">
        <Flex gap="3" align="end" style={{ flexWrap: 'wrap' }}>
          <Flex gap="1" align="center">
            <Button
              variant="secondary"
              onPress={() => update({ date: undefined })}
            >
              Today
            </Button>
            <ButtonIcon
              variant="tertiary"
              aria-label="Previous"
              icon={<RiArrowLeftSLine />}
              onPress={() => update({ date: shiftAnchor(view, anchor, -1) })}
            />
            <ButtonIcon
              variant="tertiary"
              aria-label="Next"
              icon={<RiArrowRightSLine />}
              onPress={() => update({ date: shiftAnchor(view, anchor, 1) })}
            />
            <Text as="h2" variant="title-small">
              {viewTitle(view, anchor)}
            </Text>
          </Flex>
          <div style={{ flexGrow: 1 }} />
          <ToggleButtonGroup
            aria-label="View"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={[view]}
            onSelectionChange={keys => {
              const [next] = [...keys];
              if (next) update({ view: String(next) });
            }}
          >
            <ToggleButton id="month">Month</ToggleButton>
            <ToggleButton id="week">Week</ToggleButton>
            <ToggleButton id="agenda">Agenda</ToggleButton>
          </ToggleButtonGroup>
          {categories.length > 0 && (
            <Select
              label="Category"
              selectedKey={category}
              onSelectionChange={key =>
                update({ category: key ? String(key) : undefined })
              }
              options={[
                { id: '', label: 'All categories' },
                ...categories.map(c => ({ id: c.id, label: c.label })),
              ]}
            />
          )}
          {canCreate && (
            <Button
              variant="primary"
              onPress={() =>
                setOverlay({
                  kind: 'edit-event',
                  initial: {
                    ...newEventValues(
                      anchor === today() || view !== 'month'
                        ? anchor
                        : DateTime.fromISO(anchor)
                            .startOf('month')
                            .toISODate()!,
                    ),
                    category,
                  },
                })
              }
            >
              New event
            </Button>
          )}
        </Flex>
        {body}
      </Flex>

      {overlay?.kind === 'details' && (
        <EventDetails
          occurrence={overlay.occurrence}
          onClose={close}
          onChanged={changed}
          onAction={action =>
            setOverlay(
              action.kind === 'edit-event'
                ? {
                    kind: 'edit-event',
                    event: action.event,
                    initial: eventToValues(action.event),
                  }
                : action,
            )
          }
        />
      )}
      {overlay?.kind === 'edit-event' && (
        <EventEditor
          initial={overlay.initial}
          event={overlay.event}
          onClose={close}
          onSaved={changed}
        />
      )}
      {overlay?.kind === 'edit-occurrence' && (
        <OccurrenceEditor
          occurrence={overlay.occurrence}
          onClose={close}
          onSaved={changed}
        />
      )}
    </Content>
  );
}
