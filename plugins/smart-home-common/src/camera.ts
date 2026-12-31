/** What a camera can do, other than give its last image. @public */
export interface CameraCapabilities {
  /** Whether it can be watched live. */
  live: boolean;
  /** Whether it runs on a battery, which watching live uses up faster. */
  hasBattery?: boolean;
}

/** @public */
export interface CameraState {
  /** Left out if there was none, or none is known. */
  lastEvent?: {
    /** `ding` is someone at the door who rang. */
    kind: 'motion' | 'ding';
    /** ISO 8601. */
    at: string;
  };
}
