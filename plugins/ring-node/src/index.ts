/**
 * Node library for backend plugins that use Ring doorbells and cameras.
 *
 * @packageDocumentation
 */
export { ringServiceRef } from './serviceRef';
export { createRingService } from './createRingService';
export { RingLinkError, RingNotReadyError, RingRateLimitError } from './errors';
export { splitRecording } from './splitRecording';
export type {
  RingEventPage,
  RingLinkStore,
  RingLiveSession,
  RingRecording,
  RingRecordingRequest,
  RingService,
  RingSnapshot,
  RingUnclaimedLink,
  RingWebhook,
} from './types';
