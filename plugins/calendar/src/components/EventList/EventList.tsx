import { Link } from '@backstage/core-components';
import { Badge, Flex, Text } from '@backstage/ui';
import { EventOccurrence } from '@beverts312/backstage-plugin-calendar-common';
import { ReactNode } from 'react';
import { formatDay, formatOccurrenceTime, occurrenceSpan } from '../dates';
import { useCategories } from '../useCategories';

/**
 * Props for {@link EventList}.
 *
 * @public
 */
export interface EventListProps {
  /** Sorted by start, as the calendar API returns them. */
  occurrences: EventOccurrence[];
  /** Called when an occurrence is clicked; takes precedence over `hrefFor`. */
  onSelect?: (occurrence: EventOccurrence) => void;
  /** Where each occurrence links to, e.g. the calendar page. */
  hrefFor?: (occurrence: EventOccurrence) => string | undefined;
  /** Shown when there are no occurrences. */
  emptyMessage?: string;
}

/** The day an occurrence starts, in the viewer's time zone. */
function startDay(occurrence: EventOccurrence) {
  return occurrenceSpan(occurrence).start.toISODate()!;
}

/**
 * Occurrences grouped by the day they start, each with its time, title and
 * category.
 *
 * @public
 */
export function EventList(props: EventListProps) {
  const { occurrences, onSelect, hrefFor, emptyMessage } = props;
  const { byId } = useCategories();

  if (occurrences.length === 0) {
    return (
      <Text color="secondary">{emptyMessage ?? 'No upcoming events'}</Text>
    );
  }

  const days: Array<[string, EventOccurrence[]]> = [];
  for (const occurrence of occurrences) {
    const day = startDay(occurrence);
    const last = days[days.length - 1];
    if (last && last[0] === day) {
      last[1].push(occurrence);
    } else {
      days.push([day, [occurrence]]);
    }
  }

  return (
    <Flex direction="column" gap="3">
      {days.map(([day, items]) => (
        <Flex key={day} direction="column" gap="1">
          <Text as="h3" variant="body-small" weight="bold">
            {formatDay(day)}
          </Text>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {items.map(occurrence => {
              const category = byId(occurrence.category);
              const href = hrefFor?.(occurrence);
              let title: ReactNode = occurrence.title;
              if (onSelect) {
                title = (
                  <button
                    type="button"
                    onClick={() => onSelect(occurrence)}
                    style={{
                      padding: 0,
                      border: 'none',
                      background: 'none',
                      color: 'var(--bui-fg-primary)',
                      font: 'inherit',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    {occurrence.title}
                  </button>
                );
              } else if (href) {
                title = <Link to={href}>{occurrence.title}</Link>;
              }
              return (
                <li
                  key={`${occurrence.eventId}/${occurrence.originalStart}`}
                  style={{ padding: '2px 0' }}
                >
                  <Flex gap="2" align="center">
                    <Text
                      variant="body-small"
                      color="secondary"
                      style={{ minWidth: 140 }}
                    >
                      {formatOccurrenceTime(occurrence)}
                    </Text>
                    <Text variant="body-small">{title}</Text>
                    {category && <Badge size="small">{category.label}</Badge>}
                  </Flex>
                </li>
              );
            })}
          </ul>
        </Flex>
      ))}
    </Flex>
  );
}
