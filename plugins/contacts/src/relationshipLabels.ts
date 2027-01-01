import {
  ColleagueType,
  hasEnded,
  MeetingType,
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
  'service-provider': ['Service provider', 'Service providers'],
  client: ['Client', 'Clients'],
  other: ['Other', 'Other'],
};

export const COLLEAGUE_LABELS: Record<ColleagueType, string> = {
  coworker: 'Coworker',
  partner: 'Partner',
  sales: 'Sales',
  other: 'Other',
};

/** As an option. */
export const MEETING_LABELS: Record<MeetingType, string> = {
  friend: 'Through a friend',
  'elementary-school': 'Elementary school',
  'middle-school': 'Middle school',
  'high-school': 'High school',
  college: 'College',
  work: 'Work',
  other: 'Other',
};

const MEETINGS: Record<MeetingType, string> = {
  friend: 'Met through a friend',
  'elementary-school': 'Met in elementary school',
  'middle-school': 'Met in middle school',
  'high-school': 'Met in high school',
  college: 'Met in college',
  work: 'Met at work',
  other: 'Met in another way',
};

/** How friends met. Undefined if that isn't known. */
export function describeMeeting(
  { met }: Pick<Relationship, 'met'>,
  /** The name of whom they met through. */
  through?: string,
) {
  if (met === 'friend' && through) {
    return `Met through ${through}`;
  }
  return met && MEETINGS[met];
}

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
