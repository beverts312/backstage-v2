/** @public */
export const PEOPLE_PLUGIN_ID = 'people';

/**
 * The namespace of people. It keeps them from signing in, as sign-in looks for
 * users in `default`, and the permission policy hides everything in it.
 *
 * @public
 */
export const PEOPLE_NAMESPACE = 'people';

/** The `type` of the `metadata.links` that are social profiles. @public */
export const SOCIAL_LINK_TYPE = 'social';

/**
 * What someone can be to a person, and what the person then is to them.
 *
 * @public
 */
export const RELATIONSHIP_INVERSES = {
  spouse: 'spouse',
  parent: 'child',
  child: 'parent',
  sibling: 'sibling',
  cousin: 'cousin',
  friend: 'friend',
  colleague: 'colleague',
  'service-provider': 'client',
  client: 'service-provider',
  other: 'other',
} as const;

/** @public */
export const COMPANY_API_VERSION = 'people.beverts312.io/v1alpha1';

/** @public */
export const COMPANY_KIND = 'Company';

/**
 * The catalog relation from a user to each of their companies. Companies have none
 * back, as everyone would see the names of people there.
 *
 * @public
 */
export const COMPANY_RELATION = 'personCompany';

/** What colleagues can be to each other at a company. @public */
export const COLLEAGUE_TYPES = [
  'coworker',
  'partner',
  'sales',
  'other',
] as const;

/** How friends can have met: through another friend, at a school, and so on. @public */
export const MEETING_TYPES = [
  'friend',
  'elementary-school',
  'middle-school',
  'high-school',
  'college',
  'work',
  'other',
] as const;

/** The types of relationships that can have an end. @public */
export const RELATIONSHIP_TYPES_WITH_END: readonly (keyof typeof RELATIONSHIP_INVERSES)[] =
  ['spouse'];

/**
 * The catalog relation for each type of relationship. A person has
 * `personParent` to their parent. They aren't `parentOf` and `childOf`, which
 * are for the hierarchy of groups.
 *
 * @public
 */
export const RELATIONSHIP_RELATIONS = {
  spouse: 'personSpouse',
  parent: 'personParent',
  child: 'personChild',
  sibling: 'personSibling',
  cousin: 'personCousin',
  friend: 'personFriend',
  colleague: 'personColleague',
  'service-provider': 'personServiceProvider',
  client: 'personClient',
  other: 'personOther',
} as const;
