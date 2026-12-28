import {
  Opening,
  PlaceItem,
  Point,
} from '@beverts312/backstage-plugin-places-common';
import { PlanLayerData } from '@beverts312/backstage-plugin-places-react';

/** Something in a room, or on a floor but in no room. @public */
export interface FloorPlanItem extends PlaceItem {
  title: string;
  /** The entity's `spec.type`, which with its kind decides the icon. */
  type?: string;
  /** Where its link goes, within the app. */
  href?: string;
  /** Whether it is in the place but not in the catalog. */
  isMissing?: boolean;
}

/** @public */
export interface FloorPlanRoom {
  /** Entity ref, as `kind:namespace/name`. */
  ref: string;
  title: string;
  /** Where its link goes, within the app. */
  href?: string;
  /** The corners, in the floor's coordinates. Without it, it isn't drawn. */
  outline?: Point[];
  openings?: Opening[];
  /** Their positions are from the top left corner of the room. */
  items?: FloorPlanItem[];
}

/** @public */
export interface FloorPlanProps {
  /** What this is a plan of, for screen readers. */
  label: string;
  /** Everything on the floor, or the one room to show. */
  rooms: FloorPlanRoom[];
  /** What is on the floor but in no room, in the floor's coordinates. */
  items?: FloorPlanItem[];
  /** Refs of the rooms and items to point out. */
  highlighted?: string[];
  /** Live data to show on the rooms and items. */
  layer?: PlanLayerData;
}
