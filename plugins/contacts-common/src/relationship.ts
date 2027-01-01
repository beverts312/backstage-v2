import { Relationship } from './types';

type Period = Pick<Relationship, 'start' | 'end'>;
type Properties = Omit<Relationship, 'type' | 'target'>;

/** Goes by what both have, so 2015 isn't before June 2015. */
export function isEndBeforeStart({ start, end }: Period): boolean {
  if (!start || !end) {
    return false;
  }
  const length = Math.min(start.length, end.length);
  return end.slice(0, length) < start.slice(0, length);
}

/**
 * Whether a relationship is over.
 *
 * @param now - Its date in the local time zone is today.
 * @public
 */
export function hasEnded({ end }: Period, now: Date = new Date()): boolean {
  if (!end) {
    return false;
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate(),
  )}`;
  return end <= today.slice(0, end.length);
}

/** Both of two labels, unless they are the same. @public */
export function joinLabels(a: string | undefined, b: string): string {
  return !a || a.toLowerCase() === b.toLowerCase() ? b : `${a}, ${b}`;
}

/**
 * The first of two that are the same relationship, with what only the second one
 * says about it.
 *
 * @public
 */
export function combineRelationships<T extends Properties>(
  first: T,
  second: Properties,
): T {
  const combined = { ...first };
  if (second.label) {
    combined.label = joinLabels(first.label, second.label);
  }
  const period: Period = {
    start: first.start ?? second.start,
    end: first.end ?? second.end,
  };
  // They disagree then, and the first one goes.
  if (!isEndBeforeStart(period)) {
    if (period.start) {
      combined.start = period.start;
    }
    if (period.end) {
      combined.end = period.end;
    }
  }
  return combined;
}
