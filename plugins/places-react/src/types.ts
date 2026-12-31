/** Something in a place that is on show. @public */
export interface PlanLayerItem {
  /** Entity ref, as `kind:namespace/name`. */
  ref: string;
  title: string;
  /** The entity's `spec.type`. */
  type?: string;
  /** The entity's, to tell which items a layer is about. */
  annotations?: Record<string, string>;
  /** What it measures, for a sensor: the entity's `spec.measures`. */
  measures?: string[];
  /** Whether it is in the place but not in the catalog. */
  isMissing?: boolean;
}

/** A room that is on show. @public */
export interface PlanLayerRoom {
  /** Entity ref, as `kind:namespace/name`. */
  ref: string;
  title: string;
  items?: PlanLayerItem[];
}

/**
 * Everything on show, such as a floor, also what isn't drawn as nobody measured
 * it. It stays the same object until something else is on show.
 *
 * @public
 */
export interface PlanLayerInput {
  rooms: PlanLayerRoom[];
  /** What is in no room. */
  items: PlanLayerItem[];
}

/** A state that has a color of its own. @public */
export type PlanTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

/** What a layer says of one room or item. @public */
export interface PlanMark {
  /** A few characters to write on the plan, such as `3 open`. */
  value?: string;
  /**
   * The same in full, which has to make sense without the color or the value,
   * such as `3 open windows`. It is in the list, and read by screen readers.
   */
  description: string;
  /** Its color, if it is a state. */
  tone?: PlanTone;
  /**
   * Its color, if it is an amount: how far along the layer's `scale` it is,
   * from 0 to 1. Anything beyond is shown as the nearest end.
   */
  level?: number;
}

/** The colors for `level`, and what its ends stand for. @public */
export interface PlanScale {
  /**
   * `sequential` goes from no color to a strong one, for more of something.
   * `diverging` has a color at each end and none in the middle, for two
   * opposites, such as cold and warm.
   */
  colors: 'sequential' | 'diverging';
  /** What 0 is, such as `0 %`. */
  from: string;
  /** What 0.5 is. Give it if that isn't halfway between the ends. */
  middle?: string;
  /** What 1 is, such as `100 %`. */
  to: string;
}

/**
 * What a layer shows. It says nothing of how, so that every view of a place can
 * show it.
 *
 * @public
 */
export interface PlanLayerData {
  /** By entity ref. A room without one has no color. */
  rooms?: Record<string, PlanMark>;
  /** By entity ref. */
  items?: Record<string, PlanMark>;
  /** Required to give marks a `level`. */
  scale?: PlanScale;
  /** What each tone in use means, for the legend. */
  tones?: Partial<Record<PlanTone, string>>;
  isLoading?: boolean;
  /** Why it could not load. What there is of the rest still shows. */
  error?: Error;
}

/**
 * A React hook with the live data of a layer. It is only used while its layer
 * is on.
 *
 * @public
 */
export type UsePlanLayer = (input: PlanLayerInput) => PlanLayerData;
