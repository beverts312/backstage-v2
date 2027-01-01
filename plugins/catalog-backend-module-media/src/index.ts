/**
 * Catalog backend module that adds the `MediaAsset` kind, for audio, video and
 * images, and the `MediaCollection` kind, to group them.
 *
 * @packageDocumentation
 */

export { catalogModuleMedia as default } from './module';
export { MediaProcessor } from './MediaProcessor';
export { hasMediaRole, mediaConditions } from './permissions';
