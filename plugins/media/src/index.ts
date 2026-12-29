/**
 * Plays audio and video and shows images from the Backstage catalog.
 *
 * @packageDocumentation
 */

export { mediaPlugin as default } from './plugin';
export { MediaClient, mediaApiRef } from './api';
export type { MediaApi, MediaAssetName, MediaFileProblem } from './api';
export * from './components';
