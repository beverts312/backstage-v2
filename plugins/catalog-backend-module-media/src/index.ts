/**
 * Catalog backend module that adds the `MediaAsset` kind, for audio, video and
 * images.
 *
 * @packageDocumentation
 */

export { catalogModuleMedia as default } from './module';
export { MediaProcessor } from './MediaProcessor';
export { hasMediaRole, mediaConditions } from './permissions';
