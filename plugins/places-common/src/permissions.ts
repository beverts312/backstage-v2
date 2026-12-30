import { createPermission } from '@backstage/plugin-permission-common';

/**
 * Permission to say in which place something is, for any entity and any place.
 *
 * @public
 */
export const placesPlacementWritePermission = createPermission({
  name: 'places.placement.write',
  attributes: { action: 'update' },
});

/**
 * Permission to change where any place is, how big it is, and where things are
 * in it.
 *
 * @public
 */
export const placesLayoutWritePermission = createPermission({
  name: 'places.layout.write',
  attributes: { action: 'update' },
});

/**
 * All permissions defined by the places plugin. To see places takes the
 * catalog's `catalog.entity.read`.
 *
 * @public
 */
export const placesPermissions = [
  placesPlacementWritePermission,
  placesLayoutWritePermission,
];
