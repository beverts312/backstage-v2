/** @public */
export const PLACES_PLUGIN_ID = 'places';

/** The `apiVersion` of `Place` entities. @public */
export const PLACE_API_VERSION = 'places.beverts312.io/v1alpha1';

/** The `kind` of `Place` entities. @public */
export const PLACE_KIND = 'Place';

/**
 * Says which place an entity is in. It works on any kind of entity.
 *
 * @public
 */
export const LOCATED_IN_ANNOTATION = 'places.beverts312.io/located-in';

/**
 * Says who makes something, such as `Samsung`, to filter floor plans by. It works on
 * any kind of entity, and comes before what its other annotations say.
 *
 * @public
 */
export const VENDOR_ANNOTATION = 'places.beverts312.io/vendor';
