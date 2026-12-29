/** @public */
export const CONTACTS_PLUGIN_ID = 'contacts';

/**
 * The namespace of contacts. It keeps them from signing in, as sign-in looks for
 * users in `default`, and the permission policy hides everything in it.
 *
 * @public
 */
export const CONTACTS_NAMESPACE = 'contacts';

/** The `type` of the `metadata.links` that are social profiles. @public */
export const SOCIAL_LINK_TYPE = 'social';

/**
 * What someone can be to a contact, and what the contact then is to them.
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
 * The catalog relation for each type of relationship. A contact has
 * `contactParent` to their parent. They aren't `parentOf` and `childOf`, which
 * are for the hierarchy of groups.
 *
 * @public
 */
export const RELATIONSHIP_RELATIONS = {
  spouse: 'contactSpouse',
  partner: 'contactPartner',
  parent: 'contactParent',
  child: 'contactChild',
  sibling: 'contactSibling',
  friend: 'contactFriend',
  colleague: 'contactColleague',
  other: 'contactOther',
} as const;
