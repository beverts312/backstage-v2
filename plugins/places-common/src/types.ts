import { Entity } from '@backstage/catalog-model';

/**
 * A point on a floor, or in a room. `x` goes right and `y` goes down, in the
 * building's units.
 *
 * @public
 */
export interface Point {
  x: number;
  y: number;
}

/** Where the middle of an item is. @public */
export interface ItemPosition extends Point {
  /** How high it is above the floor. Without it, it is on the floor. */
  z?: number;
}

/** A width (along x) and a depth (along y). @public */
export interface Size {
  width: number;
  depth: number;
}

/** The unit of every measurement in a building. @public */
export type PlaceUnits = 'm' | 'ft';

/** Something that is in a place. @public */
export interface PlaceItem {
  /** Entity ref, as `kind:namespace/name`. */
  ref: string;
  /**
   * The middle of the item, from the top left corner of the room or outdoor
   * place, or in the floor's coordinates for an item of a building. Without it, the item is in
   * the place but not on the plan.
   */
  position?: ItemPosition;
  /** The size of the item before it is rotated. */
  size?: Size;
  /** Clockwise, in degrees, around the middle of the item. */
  rotation?: number;
}

/** Something in a building, but in none of its rooms. @public */
export interface BuildingItem extends PlaceItem {
  /** The ID of one of the building's floors. Set if there is a position. */
  floor?: string;
}

/** @public */
export interface Floor {
  id: string;
  title?: string;
  /** From its floor to its ceiling. */
  height?: number;
  /**
   * How high it is above the building's zero height, which may be negative.
   * Use `getFloorElevations` for that of floors that don't say.
   */
  elevation?: number;
}

/** @public */
export interface Address {
  street?: string;
  city?: string;
  region?: string;
  postalCode?: string;
  country?: string;
}

/** A door or window, as a line along a wall. @public */
export interface Opening {
  type: 'door' | 'window';
  /** In the floor's coordinates, like the room's outline. */
  from: Point;
  to: Point;
}

/** The parsed `spec` of a building. @public */
export interface BuildingSpec {
  type: 'building';
  /** Entity ref, as `kind:namespace/name`. */
  owner: string;
  /** Free text, such as `house` or `office`. */
  category?: string;
  address?: Address;
  units: PlaceUnits;
  /** From bottom to top. */
  floors: Floor[];
  contents: BuildingItem[];
}

/** The parsed `spec` of a room. @public */
export interface RoomSpec {
  type: 'room';
  /** Entity ref, as `kind:namespace/name`. */
  owner: string;
  /** Free text, such as `kitchen` or `meeting room`. */
  category?: string;
  /** Entity ref of the building, as `kind:namespace/name`. */
  parent: string;
  /** The ID of one of the building's floors. Set if there is an outline. */
  floor?: string;
  /** The corners of the room, in the floor's coordinates. */
  outline?: Point[];
  /** From its floor to its ceiling, if not that of the building's floor. */
  height?: number;
  openings: Opening[];
  contents: PlaceItem[];
}

/**
 * The parsed `spec` of a place outside a building, such as a yard. It is like
 * a room without walls.
 *
 * @public
 */
export interface OutdoorSpec {
  type: 'outdoor';
  /** Entity ref, as `kind:namespace/name`. */
  owner: string;
  /** Free text, such as `yard`, `patio` or `driveway`. */
  category?: string;
  /** Entity ref of the building, as `kind:namespace/name`. */
  parent: string;
  /** The ID of the floor it is level with. Set if there is an outline. */
  floor?: string;
  /** The corners, in the floor's coordinates, so they may be negative. */
  outline?: Point[];
  contents: PlaceItem[];
}

/**
 * The parsed `spec` of a place. Its measurements are those of its layout, so it
 * has none before `applyLayout`: units are `m`, and there are no openings.
 *
 * @public
 */
export type PlaceSpec = BuildingSpec | RoomSpec | OutdoorSpec;

/**
 * An entity of kind `Place`. Its `spec` is as written, so use `getPlaceSpec`
 * to validate and read it.
 *
 * @public
 */
export interface PlaceEntity extends Entity {
  kind: 'Place';
  spec: NonNullable<Entity['spec']>;
}
