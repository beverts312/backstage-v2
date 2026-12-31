/**
 * Lets plugins show live data on the floor plans of the places plugin, and put things in
 * places.
 *
 * @packageDocumentation
 */

export { PlacesClient, placesApiRef } from './client';
export type { PlacesApi, VersionedLayout } from './client';
export { getPlaceOptions, placesOf } from './placeOptions';
export {
  SetPlaceDialog,
  SetPlaceStatus,
  useCanSetPlaces,
  useSetPlaces,
} from './SetPlace';
export type { SetPlaces, SetPlacesState, ThingToPlace } from './SetPlace';
export { PlanLayerBlueprint, planLayerDataRef } from './PlanLayerBlueprint';
export type {
  PlanLayer,
  PlanLayerBlueprintParams,
  PlanLayerReporterProps,
} from './PlanLayerBlueprint';
export {
  RoomSectionBlueprint,
  roomSectionDataRef,
} from './RoomSectionBlueprint';
export type {
  RoomSection,
  RoomSectionBlueprintParams,
  RoomSectionProps,
} from './RoomSectionBlueprint';
export {
  ItemControlsBlueprint,
  itemControlsDataRef,
} from './ItemControlsBlueprint';
export type {
  ItemControls,
  ItemControlsBlueprintParams,
  ItemControlsProps,
} from './ItemControlsBlueprint';
export type {
  PlanLayerData,
  PlanLayerInput,
  PlanLayerItem,
  PlanLayerRoom,
  PlanMark,
  PlanScale,
  PlanTone,
  UsePlanLayer,
} from './types';
