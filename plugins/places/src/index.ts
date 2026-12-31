/**
 * Floor plans for buildings and rooms in the Backstage catalog.
 *
 * @packageDocumentation
 */

export { placesPlugin as default } from './plugin';
export * from './components';
export {
  PlacesClient,
  placesApiRef,
} from '@beverts312/backstage-plugin-places-react';
export type {
  PlacesApi,
  VersionedLayout,
} from '@beverts312/backstage-plugin-places-react';
