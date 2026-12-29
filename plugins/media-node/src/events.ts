/**
 * The topic of the event that says that the YAML of a scanned asset has changed, for the
 * scan to read it soon. Its payload is a {@link MediaYamlChangedEvent}.
 *
 * @public
 */
export const MEDIA_YAML_CHANGED_TOPIC = 'media.yaml-changed';

/** @public */
export interface MediaYamlChangedEvent {
  /** The scan that the asset comes from. */
  scanId: string;
  store: string;
  path: string;
  /** Of what was written, so that the scan knows that it is complete. */
  etag: string;
}
