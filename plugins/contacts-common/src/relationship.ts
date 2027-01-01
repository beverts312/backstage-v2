import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { ColleagueDetail, Period, PersonCompany, Relationship } from './types';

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

/** The whole ref of a company, also if it is written without a kind or namespace. */
function companyRef(company: string) {
  try {
    return stringifyEntityRef(
      parseEntityRef(company, { defaultKind: 'company' }),
    );
  } catch {
    return company;
  }
}

/**
 * Whether two say the same about a company.
 *
 * @public
 */
export function isSameCompany(
  a: PersonCompany | ColleagueDetail,
  b: PersonCompany | ColleagueDetail,
): boolean {
  const typeOf = (item: PersonCompany | ColleagueDetail) =>
    'type' in item ? item.type : undefined;
  return (
    companyRef(a.company) === companyRef(b.company) &&
    typeOf(a) === typeOf(b) &&
    a.start === b.start &&
    a.end === b.end
  );
}

/** Both of two labels, unless they are the same. @public */
export function joinLabels(a: string | undefined, b: string): string {
  return !a || a.toLowerCase() === b.toLowerCase() ? b : `${a}, ${b}`;
}

/** Each service of two lists with commas once, as both sides can have them in any order. */
function joinServices(a = '', b = ''): string {
  const services = new Map<string, string>();
  for (const service of `${a},${b}`.split(',').map(item => item.trim())) {
    const key = service.toLowerCase();
    if (service && !services.has(key)) {
      services.set(key, service);
    }
  }
  return [...services.values()].join(', ');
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
  const details = first.details ?? [];
  const more = (second.details ?? []).filter(
    detail => !details.some(known => isSameCompany(known, detail)),
  );
  if (more.length > 0) {
    combined.details = [...details, ...more];
  }
  const met = first.met ?? second.met;
  if (met) {
    combined.met = met;
  }
  const metThrough = first.metThrough ?? second.metThrough;
  if (met === 'friend' && metThrough) {
    combined.metThrough = metThrough;
  }
  const service = joinServices(first.service, second.service);
  if (service) {
    combined.service = service;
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
