import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  Contact,
  ContactChange,
  ContactInput,
} from '@beverts312/backstage-plugin-contacts-common';

/**
 * Changes contacts in the catalog repo. All of it needs
 * `contacts.contact.write`.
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
}

/**
 * The API reference for {@link ContactsApi}.
 *
 * @public
 */
export const contactsApiRef = createApiRef<ContactsApi>({
  id: 'plugin.contacts.api',
});
