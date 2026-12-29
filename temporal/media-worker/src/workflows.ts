import type { MediaWorkflowInput } from '@beverts312/backstage-plugin-media-common';
import { proxyActivities } from '@temporalio/workflow';
import type { Activities } from './activities';

const { extractMetadata, makeProxy, makeThumbnail } =
  proxyActivities<Activities>({
    // The worker's own limit is shorter. Waiting for a free worker doesn't count.
    startToCloseTimeout: '24 hours',
    heartbeatTimeout: '1 minute',
    retry: {
      initialInterval: '10 seconds',
      backoffCoefficient: 4,
      maximumAttempts: 4,
    },
  });

/** Makes a copy that browsers can show or play, and adds it to the asset. */
export async function generateProxyWorkflow(
  input: MediaWorkflowInput,
): Promise<void> {
  await makeProxy(input);
}

/** Makes a small picture, and adds it to the asset. */
export async function generateThumbnailWorkflow(
  input: MediaWorkflowInput,
): Promise<void> {
  await makeThumbnail(input);
}

/** Puts what the original says about itself in the YAML of the asset. */
export async function extractMetadataWorkflow(
  input: MediaWorkflowInput,
): Promise<void> {
  await extractMetadata(input);
}
