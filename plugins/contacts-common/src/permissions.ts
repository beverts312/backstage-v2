import { createPermission } from '@backstage/plugin-permission-common';

/**
 * Permission to add, change and delete contacts.
 *
 * @public
 */
export const contactsContactWritePermission = createPermission({
  name: 'contacts.contact.write',
  attributes: { action: 'update' },
});

/**
 * Permission to search for the social profiles of a contact.
 *
 * @public
 */
export const contactsProfilesSearchPermission = createPermission({
  name: 'contacts.profiles.search',
  attributes: {},
});

/**
 * All permissions defined by the contacts plugin. To see contacts takes the
 * catalog's `catalog.entity.read`.
 *
 * @public
 */
export const contactsPermissions = [
  contactsContactWritePermission,
  contactsProfilesSearchPermission,
];
