import {
  ColleagueType,
  hasEnded,
  Relationship,
  RelationshipType,
} from '@beverts312/backstage-plugin-contacts-common';
import { formatPartialDate } from './formatDate';

/** For one, and for more. */
export const RELATIONSHIP_LABELS: Record<RelationshipType, [string, string]> = {
  spouse: ['Spouse', 'Spouses'],
  parent: ['Parent', 'Parents'],
  child: ['Child', 'Children'],
  sibling: ['Sibling', 'Siblings'],
  cousin: ['Cousin', 'Cousins'],
  friend: ['Friend', 'Friends'],
  colleague: ['Colleague', 'Colleagues'],
  other: ['Other', 'Other'],
};

export const COLLEAGUE_LABELS: Record<ColleagueType, string> = {
  coworker: 'Coworker',
  partner: 'Partner',
  sales: 'Sales',
  other: 'Other',
};

/** What someone is, or several are. */
export function getRelationshipLabel(
  type: RelationshipType,
  period: Pick<Relationship, 'start' | 'end'> = {},
  count = 1,
) {
  const label = RELATIONSHIP_LABELS[type][count === 1 ? 0 : 1];
  return hasEnded(period) ? `Former ${label.toLowerCase()}` : label;
}

/** Such as `June 2015 – 2019`. Undefined if there are no dates. */
export function describePeriod({
  start,
  end,
}: Pick<Relationship, 'start' | 'end'>) {
  if (start && end) {
    return `${formatPartialDate(start)} – ${formatPartialDate(end)}`;
  }
  if (start) {
    return `Since ${formatPartialDate(start)}`;
  }
  return end ? `Until ${formatPartialDate(end)}` : undefined;
}
