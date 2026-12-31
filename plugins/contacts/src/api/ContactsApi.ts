import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  Contact,
  ContactChange,
  ContactInput,
  ProfileSearch,
  ProfileSearchStatus,
} from '@beverts312/backstage-plugin-contacts-common';

/**
 * Changes contacts in the catalog repo, which needs `contacts.contact.write`, and
 * searches for their social profiles, which needs `contacts.profiles.search`.
 *
 * @public
 */
export interface ContactsApi {
  /** A contact as it is in the repo, which can be newer than in the catalog. */
  getContact(name: string): Promise<Contact>;
  createContact(name: string, fields: ContactInput): Promise<ContactChange>;
  /**
   * Fails with status 409 if the contact changed since it had `version`, as
   * `deleteContact` does.
   */
  updateContact(
    name: string,
    version: string,
    fields: ContactInput,
  ): Promise<ContactChange>;
  deleteContact(name: string, version: string): Promise<ContactChange>;
  /** Whether profiles can be searched for now. */
  getProfileSearchStatus(): Promise<ProfileSearchStatus>;
  startProfileSearch(name: string, usernames: string[]): Promise<ProfileSearch>;
  /** The latest search for a contact, unless there is none any more. */
  getLatestProfileSearch(name: string): Promise<ProfileSearch | undefined>;
  getProfileSearch(name: string, id: string): Promise<ProfileSearch>;
  cancelProfileSearch(name: string, id: string): Promise<void>;
  /** Adds some that the search found to the contact. Needs both permissions. */
  addFoundProfiles(
    name: string,
    id: string,
    urls: string[],
  ): Promise<ContactChange>;
}

/**
 * The API reference for {@link ContactsApi}.
 *
 * @public
 */
export const contactsApiRef = createApiRef<ContactsApi>({
  id: 'plugin.contacts.api',
});
