import type {
  DeriveMediaInput,
  DeriveMediaResult,
} from '@beverts312/backstage-plugin-media-node';
import { isCancellation, proxyActivities } from '@temporalio/workflow';
import type { Activities } from './activities';

const { probeMedia, makeThumbnail, makeProxy } = proxyActivities<Activities>({
  // The worker's own limit is shorter. Waiting for a free worker doesn't count.
  startToCloseTimeout: '24 hours',
  heartbeatTimeout: '1 minute',
  retry: {
    initialInterval: '30 seconds',
    backoffCoefficient: 4,
    maximumAttempts: 4,
  },
});

/**
 * Makes a thumbnail and a proxy of a media file, and finds out how long and big it is.
 * Files that are there already stay as they are.
 */
export async function deriveMediaWorkflow(
  input: DeriveMediaInput,
): Promise<DeriveMediaResult> {
  const { type, store, target, source, thumbnail, proxy } = input;
  const base = { type, store, target, source };
  const result = await probeMedia(base);
  let failure: { error: unknown } | undefined;
  if (thumbnail) {
    try {
      await makeThumbnail({
        ...base,
        path: thumbnail,
        duration: result.duration,
      });
    } catch (error) {
      if (isCancellation(error)) throw error;
      failure = { error }; // The proxy may still work.
    }
  }
  if (proxy) {
    await makeProxy({ ...base, path: proxy });
  }
  if (failure) {
    throw failure.error;
  }
  return result;
}
