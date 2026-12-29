/**
 * What the media backend can have made for an asset, as far as the user may.
 *
 * @public
 */
export interface MediaDeriveInfo {
  /** What isn't there. Empty if there is nothing to make. */
  missing: Array<'thumbnail' | 'proxy'>;
  /** Whether something has been made that the next scan will add. */
  isArriving: boolean;
  /** `unavailable` if Temporal can't be reached. */
  state: 'idle' | 'running' | 'failed' | 'unavailable';
  /** For `failed`. */
  reason?: string;
}
