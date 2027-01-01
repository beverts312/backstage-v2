import {
  COLLEAGUE_TYPES,
  MEETING_TYPES,
  RELATIONSHIP_INVERSES,
} from './constants';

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

/** When something was, as `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. @public */
export interface Period {
  start?: string;
  end?: string;
}

/** One of the `spec.companies` of a user. @public */
export interface PersonCompany extends Period {
  /** As `company:namespace/name`. */
  company: string;
}

/** @public */
export type ColleagueType = (typeof COLLEAGUE_TYPES)[number];

/** @public */
export type MeetingType = (typeof MEETING_TYPES)[number];

/** How two people are colleagues. @public */
export interface ColleagueDetail extends Period {
  /** As `company:namespace/name`. */
  company: string;
  type: ColleagueType;
}

/** One of the `spec.relationships` of a person. @public */
export interface Relationship {
  /** What the target is to the person: `parent` is the person's parent. */
  type: RelationshipType;
  /** The other person, as `user:namespace/name`. */
  target: string;
  /** What `other` means. */
  label?: string;
  /** When it started, as `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. */
  start?: string;
  /** When it ended, likewise. Only for {@link RELATIONSHIP_TYPES_WITH_END}. */
  end?: string;
  /** Where and how they are colleagues. Only for that type, and never empty. */
  details?: ColleagueDetail[];
  /** How they met. Only for friends. */
  met?: MeetingType;
  /** The friend they met through, as `user:namespace/name`. Only if `met` is `friend`. */
  metThrough?: string;
  /**
   * What a service provider does, such as `Plumber`. Only for them and their clients,
   * and the same for both.
   */
  service?: string;
}

/** What {@link getPersonSpec} reads from a user. @public */
export interface PersonSpec {
  details: PersonDetails;
  companies: PersonCompany[];
  relationships: Relationship[];
}
