import { useApi } from '@backstage/frontend-plugin-api';
import { ButtonIcon, Flex, Text } from '@backstage/ui';
import { RiArrowLeftSLine, RiArrowRightSLine } from '@remixicon/react';
import { DateTime } from 'luxon';
import { CSSProperties, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { calendarApiRef } from '../../api';
import {
  formatDay,
  occurrencesByDay,
  shiftAnchor,
  today,
  viewRange,
  viewTitle,
} from '../dates';
import { useCategories } from '../useCategories';
import { useCalendarLinks } from './useCalendarLinks';

/**
 * Props for {@link CalendarMonth}.
 *
 * @public
 */
export interface CalendarMonthProps {
  /** Only show events in these categories. */
  categories?: string[];
}

const MAX_DOTS = 3;

/**
 * A small month calendar with a dot for each event; days link to that day
 * on the calendar page. Without a card around it.
 *
 * @public
 */
export function CalendarMonth(props: CalendarMonthProps) {
  const { categories } = props;
  const calendarApi = useApi(calendarApiRef);
  const { byId } = useCategories();
  const { dayHref } = useCalendarLinks();
  const [anchor, setAnchor] = useState(today);
  const { days, from, to } = viewRange('month', anchor);
  const month = DateTime.fromISO(anchor).month;

  const { value } = useAsync(
    () =>
      calendarApi.listOccurrences({
        from,
        to,
        category: categories?.length === 1 ? categories[0] : undefined,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [calendarApi, anchor, categories?.join(',')],
  );
  const byDay = occurrencesByDay(
    (value ?? []).filter(
      o => !categories?.length || categories.includes(o.category ?? ''),
    ),
  );

  const cell: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 2,
    padding: '2px 0',
    borderRadius: 4,
    color: 'inherit',
    textDecoration: 'none',
  };

  return (
    <Flex direction="column" gap="2">
      <Flex align="center" justify="between">
        <ButtonIcon
          size="small"
          variant="tertiary"
          aria-label="Previous month"
          icon={<RiArrowLeftSLine />}
          onPress={() => setAnchor(a => shiftAnchor('month', a, -1))}
        />
        <Text variant="body-medium" weight="bold">
          {viewTitle('month', anchor)}
        </Text>
        <ButtonIcon
          size="small"
          variant="tertiary"
          aria-label="Next month"
          icon={<RiArrowRightSLine />}
          onPress={() => setAnchor(a => shiftAnchor('month', a, 1))}
        />
      </Flex>
      <div
        role="list"
        aria-label={viewTitle('month', anchor)}
        style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}
      >
        {days.map(day => {
          const items = byDay.get(day) ?? [];
          const date = DateTime.fromISO(day);
          const label =
            items.length > 0
              ? `${formatDay(day)}, ${items.length} ${
                  items.length === 1 ? 'event' : 'events'
                }`
              : formatDay(day);
          const content = (
            <>
              <Text
                variant="body-small"
                weight={day === today() ? 'bold' : 'regular'}
                color={date.month === month ? 'primary' : 'secondary'}
              >
                {date.day}
              </Text>
              <span style={{ display: 'flex', gap: 2, height: 6 }} aria-hidden>
                {items.slice(0, MAX_DOTS).map(o => (
                  <span
                    key={`${o.eventId}/${o.originalStart}`}
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      background:
                        byId(o.category)?.color ?? 'var(--bui-fg-secondary)',
                    }}
                  />
                ))}
              </span>
            </>
          );
          const href = dayHref(day);
          return (
            <div role="listitem" key={day}>
              {href ? (
                <a href={href} aria-label={label} title={label} style={cell}>
                  {content}
                </a>
              ) : (
                <div aria-label={label} style={cell}>
                  {content}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Flex>
  );
}
