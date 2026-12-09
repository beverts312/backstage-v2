import { EventOccurrence } from '@beverts312/backstage-plugin-calendar-common';
import { RiRepeatLine } from '@remixicon/react';
import { CSSProperties } from 'react';
import { formatOccurrenceTime } from '../dates';
import { useCategories } from '../useCategories';

/**
 * Props for {@link EventChip}.
 *
 * @public
 */
export interface EventChipProps {
  occurrence: EventOccurrence;
  /** Called when the chip is clicked. Without it, `href` is followed. */
  onSelect?: (occurrence: EventOccurrence) => void;
  href?: string;
  /** Leaves out the time, e.g. in a month grid. */
  hideTime?: boolean;
}

const chipStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  width: '100%',
  minWidth: 0,
  padding: '1px 4px',
  border: 'none',
  borderRadius: 4,
  background: 'var(--bui-bg-neutral-2)',
  color: 'var(--bui-fg-primary)',
  font: 'inherit',
  fontSize: 'var(--bui-font-size-2)',
  textAlign: 'left',
  textDecoration: 'none',
  cursor: 'pointer',
};

/**
 * One occurrence as a small chip: its category colour, time and title.
 *
 * @public
 */
export function EventChip(props: EventChipProps) {
  const { occurrence, onSelect, href, hideTime } = props;
  const category = useCategories().byId(occurrence.category);
  const time = occurrence.allDay ? undefined : formatOccurrenceTime(occurrence);
  const label = [occurrence.title, time ?? 'all day'].join(', ');

  const content = (
    <>
      <span
        aria-hidden
        style={{
          flex: 'none',
          width: 8,
          height: 8,
          borderRadius: '50%',
          background: category?.color ?? 'var(--bui-fg-secondary)',
        }}
      />
      {!hideTime && time && (
        <span style={{ flex: 'none', color: 'var(--bui-fg-secondary)' }}>
          {time.split(' – ')[0]}
        </span>
      )}
      <span
        style={
          hideTime
            ? {
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }
            : { flexBasis: '100%', overflowWrap: 'anywhere' }
        }
      >
        {occurrence.title}
      </span>
      {occurrence.recurring && (
        <RiRepeatLine
          aria-hidden
          size={12}
          style={{ flex: 'none', color: 'var(--bui-fg-secondary)' }}
        />
      )}
    </>
  );

  const style: CSSProperties = hideTime
    ? chipStyle
    : { ...chipStyle, flexWrap: 'wrap', alignItems: 'baseline' };

  if (onSelect || !href) {
    return (
      <button
        type="button"
        style={style}
        title={label}
        aria-label={label}
        onClick={() => onSelect?.(occurrence)}
      >
        {content}
      </button>
    );
  }
  return (
    <a style={style} title={label} aria-label={label} href={href}>
      {content}
    </a>
  );
}
