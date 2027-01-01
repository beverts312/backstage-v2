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
  partner: 'partner',
  parent: 'child',
  child: 'parent',
  sibling: 'sibling',
  friend: 'friend',
  colleague: 'colleague',
  other: 'other',
} as const;

/**
 * The catalog relation for each type of relationship. A person has
 * `personParent` to their parent. They aren't `parentOf` and `childOf`, which
 * are for the hierarchy of groups.
 *
 * @public
 */
export const RELATIONSHIP_RELATIONS = {
  spouse: 'personSpouse',
  partner: 'personPartner',
  parent: 'personParent',
  child: 'personChild',
  sibling: 'personSibling',
  friend: 'personFriend',
  colleague: 'personColleague',
  other: 'personOther',
} as const;
