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
  /** Who makes it, for a `Device`: its `spec.vendor`. */
  vendor?: string;
  /** The entity's, for layers. */
  annotations?: Record<string, string>;
  /** What it measures, for a sensor: its `spec.measures`. */
  measures?: string[];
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
  /** From its floor to its ceiling, if not that of its floor. */
  height?: number;
  /** Whether it is outside, so without walls. */
  isOutdoor?: boolean;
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
  /**
   * For outdoor places: the building that they are around. It is drawn as one
   * plain shape, from the outlines of its rooms.
   */
  building?: { title: string; outlines: Point[][] };
  /** Refs of the rooms and items to point out. */
  highlighted?: string[];
  /** Refs of the items to leave out. The plan keeps its size without them. */
  hidden?: string[];
  /** Live data to show on the rooms and items. */
  layer?: PlanLayerData;
  /** Whether it is as tall as the window allows, and not only as its shape needs. */
  isFilling?: boolean;
}
