import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  Person,
  PersonChange,
  PersonInput,
  ProfileSearch,
  ProfileSearchStatus,
  Relationship,
} from '@beverts312/backstage-plugin-contacts-common';

/**
 * Changes people in the catalog repo, which needs `people.person.write`, and
 * searches for their social profiles, which needs `people.profiles.search`.
 *
 * @public
 */
export interface PeopleApi {
  /** A person as it is in the repo, which can be newer than in the catalog. */
  getPerson(name: string): Promise<Person>;
  createPerson(name: string, fields: PersonInput): Promise<PersonChange>;
  /**
   * Fails with status 409 if the person changed since it had `version`, as
   * `deletePerson` does.
   */
  updatePerson(
    name: string,
    version: string,
    fields: PersonInput,
  ): Promise<PersonChange>;
  deletePerson(name: string, version: string): Promise<PersonChange>;
  /**
   * Gives a person these fields, and deletes the other one. Relationships that
   * anyone has with the other one are then with this one. Fails with status 409
   * if either changed since it had its `version`.
   */
  mergePeople(
    name: string,
    version: string,
    other: { name: string; version: string },
    fields: PersonInput,
  ): Promise<PersonChange>;
  /**
   * Gives several people the same relationship with someone, all or none. Those
   * who already have it stay as they are. Not for the type `other`.
   */
  addRelationships(
    names: string[],
    relationship: Pick<Relationship, 'type' | 'target' | 'service'>,
  ): Promise<{ isChanged: boolean; commitUrl?: string }>;
  /** Whether profiles can be searched for now. */
  getProfileSearchStatus(): Promise<ProfileSearchStatus>;
  startProfileSearch(name: string, usernames: string[]): Promise<ProfileSearch>;
  /** The latest search for a person, unless there is none any more. */
  getLatestProfileSearch(name: string): Promise<ProfileSearch | undefined>;
  getProfileSearch(name: string, id: string): Promise<ProfileSearch>;
  cancelProfileSearch(name: string, id: string): Promise<void>;
  /** Adds some that the search found to the person. Needs both permissions. */
  addFoundProfiles(
    name: string,
    id: string,
    urls: string[],
  ): Promise<PersonChange>;
}

/**
 * The API reference for {@link PeopleApi}.
 *
 * @public
 */
export const peopleApiRef = createApiRef<PeopleApi>({
  id: 'plugin.people.api',
});
