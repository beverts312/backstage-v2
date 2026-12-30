/**
 * Floor plans for buildings and rooms in the Backstage catalog.
 *
 * @packageDocumentation
 */

export { placesPlugin as default } from './plugin';
export * from './components';
export { PlacesClient, placesApiRef } from './client';
export type { PlacesApi, VersionedLayout } from './client';
