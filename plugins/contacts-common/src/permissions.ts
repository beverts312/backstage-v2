import { createPermission } from '@backstage/plugin-permission-common';

/**
 * Permission to add, change and delete people who can't sign in.
 *
 * @public
 */
export const peoplePersonWritePermission = createPermission({
  name: 'people.person.write',
  attributes: { action: 'update' },
});

/**
 * Permission to search for the social profiles of a person.
 *
 * @public
 */
export const peopleProfilesSearchPermission = createPermission({
  name: 'people.profiles.search',
  attributes: {},
});

/**
 * All permissions defined by the people plugin. To see people takes the
 * catalog's `catalog.entity.read`.
 *
 * @public
 */
export const peoplePermissions = [
  peoplePersonWritePermission,
  peopleProfilesSearchPermission,
];
