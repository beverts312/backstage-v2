import { RELATIONSHIP_INVERSES } from './constants';

/** @public */
export type RelationshipType = keyof typeof RELATIONSHIP_INVERSES;

/** @public */
export interface PhoneNumber {
  /** Such as `mobile` or `work`. */
  label?: string;
  number: string;
}

/** The `spec.details` of a user. @public */
export interface PersonDetails {
  /** As `YYYY-MM-DD`, or `MM-DD` if the year isn't known. */
  birthday?: string;
  location?: string;
  company?: string;
  title?: string;
  phones: PhoneNumber[];
  /** Usernames on other sites, to search for social profiles with. */
  usernames: string[];
}

/** One of the `spec.relationships` of a contact. @public */
export interface Relationship {
  /** What the target is to the contact: `parent` is the contact's parent. */
  type: RelationshipType;
  /** The other person, as `user:namespace/name`. */
  target: string;
  /** What `other` means. */
  label?: string;
}

/** What {@link getPerson} reads from a user. @public */
export interface Person {
  details: PersonDetails;
  relationships: Relationship[];
}
