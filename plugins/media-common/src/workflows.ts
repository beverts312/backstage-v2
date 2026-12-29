import { MediaAssetMetadata, MediaAssetType, MediaFile } from './types';

/**
 * The last run of a workflow for an asset. While it is `waiting`, no worker has started
 * with it yet.
 *
 * @public
 */
export interface MediaWorkflowRun {
  state: 'waiting' | 'running' | 'done' | 'failed';
  /** In ISO 8601. */
  startedAt: string;
  /** In ISO 8601. */
  finishedAt?: string;
  /** For `failed`: why, in words for users. */
  reason?: string;
}

/** A workflow that the user can run on an asset. @public */
export interface MediaWorkflowInfo {
  id: string;
  title: string;
  description?: string;
  /** Undefined if there was none, or if Temporal has forgotten about it. */
  run?: MediaWorkflowRun;
}

/** @public */
export interface MediaWorkflowList {
  workflows: MediaWorkflowInfo[];
  /** Whether Temporal can't be reached, so there is no `run` and none can start. */
  isUnavailable?: boolean;
}

/**
 * The only argument of each workflow. With `run`, its worker gets everything else from
 * `/api/media/runs/<run>`.
 *
 * @public
 */
export interface MediaWorkflowInput {
  /** The entity ref of the asset. */
  asset: string;
  /** The ID of the workflow in `media.workflows`. */
  workflow: string;
  /** Lets a worker read and change the asset for as long as this is running. */
  run: string;
}

/** What a worker gets to know about the asset of a run. @public */
export interface MediaRunInfo {
  asset: string;
  workflow: string;
  type: MediaAssetType;
  duration?: number;
  /** Their place is the index in `/runs/<run>/files/<index>`. */
  files: MediaFile[];
  /**
   * The best file to make others from. Undefined if there is none, such as for an SVG.
   */
  source?: number;
}

/** What a worker found out about the source of an asset. @public */
export interface MediaRunMetadata {
  /** Which file it is about. */
  file: Pick<MediaFile, 'store' | 'path'> &
    Partial<Pick<MediaFile, 'size' | 'width' | 'height' | 'codec'>>;
  /** In seconds. */
  duration?: number;
  /** Only used if the asset has none yet. */
  capturedAt?: string;
  /** Replaces all that was there. */
  metadata?: MediaAssetMetadata;
}

/** The type of a failure whose message is for users. @public */
export const MEDIA_WORKFLOW_PROBLEM = 'MediaProblem';
