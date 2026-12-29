import { RelationshipType } from '@beverts312/backstage-plugin-contacts-common';

/** For one, and for more. */
export const RELATIONSHIP_LABELS: Record<RelationshipType, [string, string]> = {
  spouse: ['Spouse', 'Spouses'],
  partner: ['Partner', 'Partners'],
  parent: ['Parent', 'Parents'],
  child: ['Child', 'Children'],
  sibling: ['Sibling', 'Siblings'],
  friend: ['Friend', 'Friends'],
  colleague: ['Colleague', 'Colleagues'],
  other: ['Other', 'Other'],
};
