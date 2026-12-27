import {
  ActivityCancellationType,
  proxyActivities,
} from '@temporalio/workflow';
import type { Activities } from '../activities';
import type { CloudImportResult } from '../activities/cloudImport';
import type { CloudImportInput } from '../types';

const { importCloudResources } = proxyActivities<Activities>({
  startToCloseTimeout: '1 hour',
  heartbeatTimeout: '1 minute',
  cancellationType: ActivityCancellationType.WAIT_CANCELLATION_COMPLETED,
  retry: {
    maximumAttempts: 3,
    // A person has to fix these. They are the importer's error names.
    nonRetryableErrorTypes: [
      'ImportConfigError',
      'MappingError',
      'MassDeletionError',
      'MissingProviderError',
      'RepoParseError',
    ],
  },
});

/** Import cloud resources into the entity repo, as a pull request. */
export async function cloudResourcesImportWorkflow(
  input: CloudImportInput,
): Promise<CloudImportResult> {
  return importCloudResources(input);
}
